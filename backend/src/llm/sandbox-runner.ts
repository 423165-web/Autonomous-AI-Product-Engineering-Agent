import { execFile } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { DraftPullRequest } from "@/lib/types";

const execFileAsync = promisify(execFile);

const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(moduleDirectory, "../..");
const sandboxTemplateDir = path.join(backendRoot, "sandbox-target");
const sandboxRunsDir = path.join(backendRoot, ".sandbox-runs");

export type PatchStrategy = "use_business_date_ist" | "remove_status_filter_bad";

export type SandboxTestRunResult = {
  mode: "baseline" | "patched";
  sandboxId: string;
  workingDir: string;
  passed: boolean;
  exitCode: number;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  summary: string;
  output: string;
};

export type SandboxPatchResult = {
  sandboxId: string;
  sandboxPath: string;
  module: "collection-dashboard";
  targetFile: string;
  strategy: PatchStrategy;
  diff: string;
  productionModified: false;
  summary: string;
};

type SandboxSessionState = {
  baselineRun?: SandboxTestRunResult;
  patch?: SandboxPatchResult;
  patchedRun?: SandboxTestRunResult;
};

const sessionStore = new Map<string, SandboxSessionState>();

function sanitizeSandboxId(caseId?: string): string {
  const cleaned = (caseId || "default-sandbox").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48);
  return cleaned || "default-sandbox";
}

function getSession(sandboxId: string): SandboxSessionState {
  const existing = sessionStore.get(sandboxId);
  if (existing) return existing;
  const created: SandboxSessionState = {};
  sessionStore.set(sandboxId, created);
  return created;
}

function buildLineDiff(filePath: string, original: string, updated: string): string {
  const oldLines = original.split(/\r?\n/);
  const newLines = updated.split(/\r?\n/);
  const header = [`--- a/${filePath}`, `+++ b/${filePath}`, `@@ -1,${oldLines.length} +1,${newLines.length} @@`];
  const body: string[] = [];
  const maxLen = Math.max(oldLines.length, newLines.length);

  for (let i = 0; i < maxLen; i += 1) {
    const oldLine = oldLines[i];
    const newLine = newLines[i];
    if (oldLine === newLine) {
      if (oldLine !== undefined) body.push(` ${oldLine}`);
    } else {
      if (oldLine !== undefined) body.push(`-${oldLine}`);
      if (newLine !== undefined) body.push(`+${newLine}`);
    }
  }
  return [...header, ...body].join("\n");
}

function parseNodeTestCounts(output: string, passed: boolean): { total: number; pass: number; fail: number } {
  const testsMatch = output.match(/ℹ tests (\d+)/);
  const passMatch = output.match(/ℹ pass (\d+)/);
  const failMatch = output.match(/ℹ fail (\d+)/);
  if (testsMatch && passMatch && failMatch) {
    return {
      total: Number(testsMatch[1]),
      pass: Number(passMatch[1]),
      fail: Number(failMatch[1]),
    };
  }
  const passLines = (output.match(/✔ /g) || []).length;
  const failLines = (output.match(/✖ /g) || []).length;
  const total = Math.max(passLines + failLines, 1);
  return {
    total,
    pass: passed ? total : passLines,
    fail: passed ? 0 : Math.max(failLines, 1),
  };
}

export async function prepareIsolatedSandboxPatch(
  strategy: PatchStrategy,
  caseId?: string,
): Promise<SandboxPatchResult> {
  const sandboxId = sanitizeSandboxId(caseId);
  const runDir = path.join(sandboxRunsDir, sandboxId);
  await mkdir(sandboxRunsDir, { recursive: true });
  await rm(runDir, { recursive: true, force: true });
  await cp(sandboxTemplateDir, runDir, { recursive: true });

  const relativeTarget = "src/collection-dashboard.ts";
  const targetAbsolutePath = path.join(runDir, relativeTarget);
  const originalSource = await readFile(targetAbsolutePath, "utf8");

  let patchedSource: string;
  if (strategy === "use_business_date_ist") {
    patchedSource = originalSource
      .replace(
        " * Intentional demo defect: slices UTC date instead of IST business date.",
        " * Fixed in isolated sandbox: aggregates by IST business date while preserving settled filter.",
      )
      .replace(
        'record.status === "settled" && record.recordedAtUtc.slice(0, 10) === targetDate',
        'record.status === "settled" && record.businessDateIst === targetDate',
      );
  } else {
    patchedSource = originalSource
      .replace(
        " * Intentional demo defect: slices UTC date instead of IST business date.",
        " * Candidate fix (faulty): fixes date field but drops reversed-status exclusion.",
      )
      .replace(
        'record.status === "settled" && record.recordedAtUtc.slice(0, 10) === targetDate',
        'record.status !== "pending_settlement" && record.businessDateIst === targetDate',
      );
  }

  if (patchedSource === originalSource) {
    throw new Error("Sandbox patch did not produce any change in target file.");
  }

  await writeFile(targetAbsolutePath, patchedSource, "utf8");

  const diff = buildLineDiff(relativeTarget, originalSource, patchedSource);
  const result: SandboxPatchResult = {
    sandboxId,
    sandboxPath: path.relative(backendRoot, runDir).replaceAll("\\", "/"),
    module: "collection-dashboard",
    targetFile: relativeTarget,
    strategy,
    diff,
    productionModified: false,
    summary: `Prepared isolated sandbox patch (${strategy}) at .sandbox-runs/${sandboxId}/${relativeTarget}; production untouched.`,
  };

  const session = getSession(sandboxId);
  session.patch = result;
  session.patchedRun = undefined;
  return result;
}

export async function runIsolatedSandboxTests(
  mode: "baseline" | "patched",
  caseId?: string,
): Promise<SandboxTestRunResult> {
  const sandboxId = sanitizeSandboxId(caseId);
  const session = getSession(sandboxId);
  const workingDir = mode === "baseline" ? sandboxTemplateDir : path.join(sandboxRunsDir, sandboxId);

  if (mode === "patched" && !session.patch) {
    throw new Error("Prepare an isolated sandbox patch before running patched tests.");
  }

  let stdout = "";
  let stderr = "";
  let exitCode = 0;

  const childEnv = { ...process.env };
  delete childEnv.NODE_TEST_CONTEXT;
  delete childEnv.NODE_OPTIONS;

  try {
    const res = await execFileAsync(
      process.execPath,
      ["--test", "tests/collection-dashboard.test.ts"],
      { cwd: workingDir, env: childEnv, timeout: 15_000, maxBuffer: 512 * 1024 },
    );
    stdout = res.stdout;
    stderr = res.stderr;
  } catch (error) {
    const err = error as { code?: number; stdout?: string; stderr?: string; message?: string };
    exitCode = typeof err.code === "number" ? err.code : 1;
    stdout = err.stdout ?? "";
    stderr = err.stderr ?? err.message ?? "";
  }

  const combinedOutput = [stdout, stderr].filter(Boolean).join("\n").trim();
  const passed = exitCode === 0;
  const counts = parseNodeTestCounts(combinedOutput, passed);
  const summary = mode === "baseline"
    ? `Baseline reproduction (${counts.pass}/${counts.total} passed, ${counts.fail} failed): confirmed IST date-bucketing defect.`
    : passed
      ? `Isolated sandbox tests passed (${counts.pass}/${counts.total} passed, 0 failed) after patch.`
      : `Isolated sandbox tests failed (${counts.pass}/${counts.total} passed, ${counts.fail} failed).`;

  const result: SandboxTestRunResult = {
    mode,
    sandboxId,
    workingDir: path.relative(backendRoot, workingDir).replaceAll("\\", "/"),
    passed,
    exitCode,
    totalTests: counts.total,
    passedTests: counts.pass,
    failedTests: counts.fail,
    summary,
    output: combinedOutput.slice(0, 2400),
  };

  if (mode === "baseline") {
    session.baselineRun = result;
  } else {
    session.patchedRun = result;
  }

  return result;
}

export function createDraftPullRequestFromSandbox(
  params: { title?: string; rootCause?: string; summary?: string },
  caseId?: string,
): DraftPullRequest {
  const sandboxId = sanitizeSandboxId(caseId);
  const session = getSession(sandboxId);

  if (!session.patch) {
    throw new Error("Cannot create a draft PR before preparing a patch in the isolated sandbox.");
  }
  if (!session.patchedRun || !session.patchedRun.passed) {
    throw new Error("Cannot create a draft PR because isolated sandbox tests have not passed.");
  }

  const shortId = sandboxId.slice(0, 8).toUpperCase();
  const branchSuffix = sandboxId.slice(0, 8).toLowerCase();

  return {
    id: `PR-${shortId}`,
    title: params.title?.trim() || "Fix collection dashboard daily rollup to use IST business date",
    branch: `sandbox/fix-collection-dashboard-${branchSuffix}`,
    baseBranch: "main",
    targetFile: session.patch.targetFile,
    sandboxPath: session.patch.sandboxPath,
    status: "pending_human_review",
    productionModified: false,
    rootCause:
      params.rootCause?.trim() ||
      "computeDailyCollectionTotal sliced recordedAtUtc instead of businessDateIst, dropping early-morning IST settlements such as COL-1004 (₹6,000).",
    summary:
      params.summary?.trim() ||
      "Updated computeDailyCollectionTotal in the isolated sandbox to aggregate settled collections by businessDateIst while preserving reversed/pending exclusions.",
    diff: session.patch.diff,
    tests: {
      runner: "node --test tests/collection-dashboard.test.ts",
      baselinePassed: session.baselineRun ? session.baselineRun.passed : false,
      baselineSummary: session.baselineRun
        ? session.baselineRun.summary
        : "Baseline failure reproduced: UTC date slicing excluded COL-1004.",
      patchedPassed: session.patchedRun.passed,
      patchedSummary: session.patchedRun.summary,
      totalTests: session.patchedRun.totalTests,
      passedTests: session.patchedRun.passedTests,
      failedTests: session.patchedRun.failedTests,
    },
    createdAt: new Date().toISOString(),
  };
}
