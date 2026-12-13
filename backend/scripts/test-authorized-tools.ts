import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  ToolAuthorizationError,
  allowedTools,
  executeAllowedTool,
  getAuthorizedToolCatalog,
} from "@/llm/tools";
import { runSandboxWorkflow } from "@/lib/workflow";
import { createGitHubReviewTicket, GitHubIntegrationError } from "../src/integrations/github-issues";
import type { DraftPullRequest } from "../src/lib/types";
import {
  canReview,
  createSessionToken,
  requireAuth,
  revokeSessionToken,
  verifySessionToken,
} from "../src/auth/session";

test("catalog exposes authorized tools and explicitly blocks production mutations", () => {
  const catalog = getAuthorizedToolCatalog();
  assert.equal(catalog.liveSystemAccess, false);
  assert.equal(catalog.authorizedTools.length, allowedTools.length);
  assert.ok(catalog.blockedActions.some((item) => item.name === "modify_production_code"));
  assert.ok(catalog.blockedActions.some((item) => item.name === "write_live_database"));
  assert.ok(catalog.blockedActions.some((item) => item.name === "merge_to_production"));
});

test("read-only demo dashboard tool computes reproducible ₹6,000 UTC vs IST discrepancy", async () => {
  const result = await executeAllowedTool("get_demo_dashboard_snapshot", { metric: "collections" });
  assert.equal(result.summary.authorized, true);
  assert.equal(result.summary.scope, "read_only");
  assert.equal(result.data.liveSystemQueried, false);
  assert.equal(result.data.displayedTotal, 118500);
  assert.equal(result.data.expectedTotal, 124500);
  assert.equal(result.data.difference, 6000);
  assert.deepEqual(result.data.missingRecordIds, ["COL-1004"]);
});

test("query_demo_records, search_demo_logs, inspect_demo_app_module, and search_known_issues return grounded demo evidence", async () => {
  const records = await executeAllowedTool("query_demo_records", { dataset: "collections", status: "settled", limit: 10 });
  assert.equal(records.data.totalMatched, 5);

  const logs = await executeAllowedTool("search_demo_logs", { service: "dialer-service", query: "QUIET_HOURS_19_00" });
  assert.equal(logs.data.totalMatched, 2);

  const mod = await executeAllowedTool("inspect_demo_app_module", { module: "collection-dashboard" });
  assert.ok((mod.data.module as { filePath: string }).filePath.includes("collection-dashboard.ts"));

  const knowledge = await executeAllowedTool("search_known_issues", { query: "7 pm compliance" });
  assert.ok((knowledge.data.totalMatched as number) >= 1);
});

test("run_demo_reproduction reproduces dashboard bug and catches regression failure for Scenario 5", async () => {
  const repro = await executeAllowedTool("run_demo_reproduction", { target: "collection-dashboard-repro" });
  const check = repro.data.check as { reproduced: boolean; passed: boolean };
  assert.equal(check.reproduced, true);
  assert.equal(check.passed, false);

  const failedValidation = await executeAllowedTool("run_demo_reproduction", { target: "proposed-fix-validation" });
  const failCheck = failedValidation.data.check as { passed: boolean; details: { includedInvalidRecord: string } };
  assert.equal(failCheck.passed, false);
  assert.equal(failCheck.details.includedInvalidRecord, "COL-1005");
});

test("authorization policy blocks production mutations, unknown tools, disallowed roles, and bad arguments", async () => {
  await assert.rejects(
    () => executeAllowedTool("modify_production_code", {}),
    (err) => err instanceof ToolAuthorizationError && err.code === "UNAUTHORIZED_TOOL",
  );

  await assert.rejects(
    () => executeAllowedTool("merge_to_production", {}),
    (err) => err instanceof ToolAuthorizationError && err.code === "UNAUTHORIZED_TOOL",
  );

  await assert.rejects(
    () => executeAllowedTool("unknown_shell_exec", {}),
    (err) => err instanceof ToolAuthorizationError && err.code === "UNAUTHORIZED_TOOL",
  );

  await assert.rejects(
    () => executeAllowedTool("search_demo_logs", { service: "dialer-service" }, { actorRole: "requester" }),
    (err) => err instanceof ToolAuthorizationError && err.code === "UNAUTHORIZED_TOOL",
  );

  await assert.rejects(
    () => executeAllowedTool("get_demo_dashboard_snapshot", { metric: "collections", extra: "bad" }),
    (err) => err instanceof ToolAuthorizationError && err.code === "INVALID_ARGUMENTS",
  );
});

test("sandbox workflow invokes authorized tools across mandatory scenarios", async () => {
  const bugFlow = await runSandboxWorkflow("The collection dashboard is showing incorrect numbers.", []);
  assert.equal(bugFlow.analysis.category, "Bug");
  assert.ok(bugFlow.toolCalls.length >= 2);
  assert.ok(bugFlow.toolCalls.every((call) => call.authorized === true));

  const complianceFlow = await runSandboxWorkflow("The system is not allowing agents to call customers after 7 PM. Please fix this.", []);
  assert.equal(complianceFlow.analysis.category, "Configuration / operations");
  assert.ok(complianceFlow.toolCalls.some((call) => call.name === "get_demo_call_policy"));

  const failedFixFlow = await runSandboxWorkflow("The proposed bug fix was made, but the test cases fail.", [], "case-fail-demo");
  assert.equal(failedFixFlow.analysis.status, "Escalated");
  assert.equal(failedFixFlow.analysis.draftPr, undefined);
  assert.ok(failedFixFlow.toolCalls.some((call) => call.name === "run_sandbox_tests"));
});

test("create_draft_pr refuses when isolated sandbox tests fail", async () => {
  const caseId = "case-bad-patch-check";
  await executeAllowedTool("prepare_sandbox_patch", { module: "collection-dashboard", strategy: "remove_status_filter_bad" }, { caseId });
  const testRun = await executeAllowedTool("run_sandbox_tests", { mode: "patched" }, { caseId });
  assert.equal((testRun.data.testRun as { passed: boolean }).passed, false);

  await assert.rejects(
    () => executeAllowedTool("create_draft_pr", {}, { caseId }),
    (err) => err instanceof ToolAuthorizationError && err.code === "INVALID_ARGUMENTS",
  );
});

test("full bug-resolution path gathers details, reproduces, patches in isolated sandbox, runs tests, and creates draft PR without changing production", async () => {
  const targetSourcePath = path.join(process.cwd(), "sandbox-target", "src", "collection-dashboard.ts");
  const baselineBefore = await readFile(targetSourcePath, "utf8");

  const caseId = "case-full-bug-resolution";
  const initialMessage = "The collection dashboard is showing incorrect numbers.";
  const first = await runSandboxWorkflow(initialMessage, [], caseId);
  assert.equal(first.analysis.status, "Gathering context");
  assert.equal(first.analysis.draftPr, undefined);

  const followUp = await runSandboxWorkflow(
    "Date range is 2026-12-12, all branches, expected 124500 but saw 118500.",
    [
      { role: "user", content: initialMessage },
      { role: "assistant", content: first.analysis.response },
    ],
    caseId,
  );

  assert.ok(followUp.analysis.confidence > first.analysis.confidence);
  assert.deepEqual(followUp.analysis.questions, []);
  assert.equal(followUp.analysis.status, "Ready for review");
  assert.ok(followUp.analysis.response.includes("recorded the supplied date range and branch scope"));
  assert.ok(followUp.toolCalls.some((call) => call.name === "run_demo_reproduction"));
  assert.ok(followUp.toolCalls.some((call) => call.name === "prepare_sandbox_patch"));
  assert.ok(followUp.toolCalls.some((call) => call.name === "run_sandbox_tests"));
  assert.ok(followUp.toolCalls.some((call) => call.name === "create_draft_pr"));

  assert.ok(followUp.analysis.draftPr, "Expected a draft PR to be attached");
  assert.equal(followUp.analysis.draftPr.status, "pending_human_review");
  assert.equal(followUp.analysis.draftPr.productionModified, false);
  assert.equal(followUp.analysis.draftPr.tests.baselinePassed, false);
  assert.equal(followUp.analysis.draftPr.tests.patchedPassed, true);
  assert.equal(followUp.analysis.draftPr.tests.passedTests, 3);
  assert.equal(followUp.analysis.draftPr.tests.failedTests, 0);
  assert.ok(followUp.analysis.draftPr.diff.includes("-    .filter((record) => record.status === \"settled\" && record.recordedAtUtc.slice(0, 10) === targetDate)"));
  assert.ok(followUp.analysis.draftPr.diff.includes("+    .filter((record) => record.status === \"settled\" && record.businessDateIst === targetDate)"));

  const baselineAfter = await readFile(targetSourcePath, "utf8");
  assert.equal(baselineAfter, baselineBefore, "Production/baseline target file must never be auto-modified");
});

test("product discovery captures supplied fields and keeps unanswered items open", async () => {
  const first = await runSandboxWorkflow("We need AI to improve agent productivity.", []);
  assert.equal(first.analysis.category, "Feature request");
  assert.ok(first.analysis.questions.some((question) => question.includes("workflow")));
  assert.ok(first.analysis.questions.some((question) => question.includes("baseline")));
  assert.ok(first.toolCalls.some((call) => call.name === "search_known_issues"));

  const followUp = await runSandboxWorkflow(
    "Collections agents spend 2 minutes on post-call disposition; current baseline is 6 minutes and target is under 4 minutes without reducing QA accuracy.",
    [
      { role: "user", content: "We need AI to improve agent productivity." },
      { role: "assistant", content: first.analysis.response },
    ],
  );
  assert.equal(followUp.analysis.productDiscovery?.affectedUsers.status, "answered");
  assert.equal(followUp.analysis.productDiscovery?.workflow.status, "answered");
  assert.equal(followUp.analysis.productDiscovery?.baseline.status, "answered");
  assert.equal(followUp.analysis.productDiscovery?.successMetrics.status, "answered");
  assert.equal(followUp.analysis.productDiscovery?.alternatives.status, "open");
  assert.equal(followUp.analysis.productDiscovery?.dependencies.status, "open");
  assert.equal(followUp.analysis.productDiscovery?.edgeCases.status, "open");
  assert.equal(followUp.analysis.productDiscovery?.acceptanceCriteria.status, "open");
  assert.equal(followUp.analysis.status, "Gathering context");
  assert.ok(followUp.analysis.questions.some((question) => question.includes("alternatives")));
  assert.ok(followUp.analysis.prd.some((item) => item.includes("Baseline:")));
});

test("conflicting stakeholder scenario preserves conflict and asks for an owner decision", async () => {
  const result = await runSandboxWorkflow(
    "Two stakeholders provide contradictory requirements for the same feature.",
    [],
  );
  assert.equal(result.analysis.category, "Needs more information");
  assert.ok(result.analysis.questions.some((question) => question.includes("Who owns the final decision")));
  assert.ok(result.analysis.evidence.some((item) => item.includes("neither has been silently overwritten")));
});


test("GitHub review ticket write requires engineer approval and targets one private repo", async () => {
  const draft: DraftPullRequest = {
    id: "PR-TEST1234",
    title: "Fix dashboard rollup",
    branch: "sandbox/fix-dashboard-test1234",
    baseBranch: "main",
    targetFile: "src/collection-dashboard.ts",
    sandboxPath: ".sandbox-runs/test-case",
    status: "approved_for_merge",
    productionModified: false,
    rootCause: "UTC bucketing omitted an IST settlement.",
    summary: "Use the business date when rolling up settled collections.",
    diff: "fixture diff",
    tests: {
      runner: "node --test",
      baselinePassed: false,
      baselineSummary: "Baseline reproduced the bug.",
      patchedPassed: true,
      patchedSummary: "All sandbox checks passed.",
      totalTests: 3,
      passedTests: 3,
      failedTests: 0,
    },
    createdAt: new Date().toISOString(),
    reviewedBy: "engineer01 (engineer)",
  };
  const caseId = "5e5fae78-65fb-4e4d-8a3c-89af1e710001";
  let writeCount = 0;
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/repos/test-owner/private-test")) {
      return Response.json({ private: true });
    }
    if (url.includes("/issues?state=all")) return Response.json([]);
    if (url.endsWith("/issues") && init?.method === "POST") {
      writeCount += 1;
      const payload = JSON.parse(String(init.body)) as { title: string; body: string };
      assert.ok(payload.title.includes(caseId.slice(0, 8)));
      assert.ok(payload.body.includes("All sandbox checks passed."));
      assert.ok(payload.body.includes("Production was not modified."));
      return Response.json({ number: 42, html_url: "https://github.com/test-owner/private-test/issues/42", created_at: new Date().toISOString() }, { status: 201 });
    }
    throw new Error("Unexpected GitHub API request: " + url);
  };

  const unreviewed = { ...draft, status: "pending_human_review" as const, reviewedBy: undefined };
  await assert.rejects(
    () => createGitHubReviewTicket(unreviewed, caseId, { token: "test-token", repository: "test-owner/private-test" }, fetcher),
    (error: unknown) => error instanceof GitHubIntegrationError && error.statusCode === 409,
  );
  assert.equal(writeCount, 0, "No GitHub write occurs before engineer approval.");

  const ticket = await createGitHubReviewTicket(draft, caseId, { token: "test-token", repository: "test-owner/private-test" }, fetcher);
  assert.equal(ticket.number, 42);
  assert.equal(ticket.repository, "test-owner/private-test");
  assert.equal(writeCount, 1);

  let publicWriteCount = 0;
  const publicRepoFetcher: typeof fetch = async () => {
    publicWriteCount += 1;
    return Response.json({ private: false });
  };
  await assert.rejects(
    () => createGitHubReviewTicket(draft, caseId, { token: "test-token", repository: "test-owner/public-repo" }, publicRepoFetcher),
    (error: unknown) => error instanceof GitHubIntegrationError && error.statusCode === 409,
  );
  assert.equal(publicWriteCount, 1, "Public repository rejection happens before issue creation.");
});

test("signed sessions expire, reject tampering, revoke on logout, and enforce reviewer roles", () => {
  const secret = "auth-test-session-secret-at-least-32-bytes-long";
  const engineer = { id: "eng01", username: "engineer01", role: "engineer" as const };
  const productManager = { id: "pm01", username: "pm01", role: "product_manager" as const };
  const requester = { id: "req01", username: "req01", role: "requester" as const };
  const now = Date.now();
  const session = createSessionToken(engineer, secret, now);

  assert.equal(verifySessionToken(session.token, secret, now)?.role, "engineer");
  assert.equal(verifySessionToken(session.token + "tampered", secret, now), null);
  assert.equal(verifySessionToken(session.token, secret, now + 9 * 60 * 60 * 1000), null);
  assert.equal(canReview(engineer as typeof engineer & { expiresAt: number }, "draft_pr"), true);
  assert.equal(canReview(engineer as typeof engineer & { expiresAt: number }, "product_requirement"), false);
  assert.equal(canReview(productManager as typeof engineer & { expiresAt: number }, "product_requirement"), true);
  assert.equal(canReview(requester as typeof engineer & { expiresAt: number }, "draft_pr"), false);

  revokeSessionToken(session.token);
  assert.equal(verifySessionToken(session.token, secret, now), null);
});


test("case API authentication middleware rejects anonymous and tampered sessions", () => {
  const priorSecret = process.env.AUTH_SESSION_SECRET;
  const secret = "middleware-test-session-secret-at-least-32-characters";
  process.env.AUTH_SESSION_SECRET = secret;
  try {
    const identity = { id: "engineer:reviewer1", username: "reviewer1", role: "engineer" as const };
    const session = createSessionToken(identity, secret);
    let statusCode = 200;
    let nextCalled = false;
    const response = {
      status(code: number) { statusCode = code; return this; },
      json(_body: unknown) { return this; },
    };

    const anonymousRequest = { header: () => undefined };
    requireAuth(anonymousRequest as never, response as never, () => { nextCalled = true; });
    assert.equal(statusCode, 401);
    assert.equal(nextCalled, false);

    statusCode = 200;
    const validRequest = { header: () => "Bearer " + session.token } as { header: () => string; auth?: unknown };
    requireAuth(validRequest as never, response as never, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal((validRequest.auth as { role: string }).role, "engineer");

    statusCode = 200;
    nextCalled = false;
    const tamperedRequest = { header: () => "Bearer " + session.token + "x" };
    requireAuth(tamperedRequest as never, response as never, () => { nextCalled = true; });
    assert.equal(statusCode, 401);
    assert.equal(nextCalled, false);
  } finally {
    if (priorSecret === undefined) delete process.env.AUTH_SESSION_SECRET;
    else process.env.AUTH_SESSION_SECRET = priorSecret;
  }
});
