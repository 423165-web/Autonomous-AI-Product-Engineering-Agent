import type { DraftPullRequest, ToolActorRole, ToolCallSummary } from "@/lib/types";
import {
  AUTHORIZED_TOOL_POLICIES,
  DENIED_PRODUCTION_ACTIONS,
  authorizeToolCall,
} from "@/llm/tool-policy";
import {
  createDraftPullRequestFromSandbox,
  prepareIsolatedSandboxPatch,
  runIsolatedSandboxTests,
  type PatchStrategy,
} from "@/llm/sandbox-runner";
import { demoAppLogs, type DemoLogLevel } from "@/lib/demo-app/logs";
import {
  computeCollectionDashboardSnapshot,
  demoModules,
  evaluateDialerPolicy,
  runDemoCheck,
  type DemoCheckTarget,
  type DemoModuleId,
} from "@/lib/demo-app/modules";
import {
  callAttemptRecords,
  collectionRecords,
  compliancePolicies,
  historicalKnowledgeRecords,
} from "@/lib/demo-app/records";

export class ToolAuthorizationError extends Error {
  readonly code: "UNAUTHORIZED_TOOL" | "INVALID_ARGUMENTS";

  constructor(code: "UNAUTHORIZED_TOOL" | "INVALID_ARGUMENTS", message: string) {
    super(message);
    this.name = "ToolAuthorizationError";
    this.code = code;
  }
}

export type ToolExecutionContext = {
  actorRole?: ToolActorRole;
  caseId?: string;
};

export const allowedTools = [
  {
    type: "function",
    function: {
      name: "get_demo_dashboard_snapshot",
      description: "Read the demo collection dashboard snapshot and compare displayed vs expected totals. Sample data only; never production.",
      parameters: {
        type: "object",
        properties: { metric: { type: "string", enum: ["collections"] } },
        required: ["metric"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_demo_call_policy",
      description: "Read the demo quiet-hours calling compliance policy and sample call blocks. Sample data only; never production.",
      parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "query_demo_records",
      description: "Query sample records in the demo sandbox (collections, calls, or policies) with bounded read-only filters.",
      parameters: {
        type: "object",
        properties: {
          dataset: { type: "string", enum: ["collections", "calls", "policies"] },
          status: { type: "string" },
          date: { type: "string" },
          limit: { type: "number" },
        },
        required: ["dataset"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_demo_logs",
      description: "Search structured demo application logs by service, severity level, or keyword.",
      parameters: {
        type: "object",
        properties: {
          service: {
            type: "string",
            enum: ["collection-dashboard", "dialer-service", "whatsapp-notifier", "ci-test-runner"],
          },
          level: { type: "string", enum: ["INFO", "WARN", "ERROR"] },
          query: { type: "string" },
          limit: { type: "number" },
        },
        required: [],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "inspect_demo_app_module",
      description: "Inspect a registered demo application module's behavior, owner, invariants, and code excerpt.",
      parameters: {
        type: "object",
        properties: {
          module: { type: "string", enum: ["collection-dashboard", "dialer-policy", "whatsapp-notifier"] },
        },
        required: ["module"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_demo_reproduction",
      description: "Execute a safe, read-only deterministic check in the demo app to reproduce an issue or validate a scenario.",
      parameters: {
        type: "object",
        properties: {
          target: {
            type: "string",
            enum: ["collection-dashboard-repro", "dialer-quiet-hours-check", "proposed-fix-validation"],
          },
        },
        required: ["target"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_known_issues",
      description: "Search historical bugs, PRDs, and org business rules in the demo knowledge base.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          limit: { type: "number" },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "prepare_sandbox_patch",
      description: "Apply an allowlisted code fix inside an isolated sandbox copy of collection-dashboard. Never changes production.",
      parameters: {
        type: "object",
        properties: {
          module: { type: "string", enum: ["collection-dashboard"] },
          strategy: { type: "string", enum: ["use_business_date_ist", "remove_status_filter_bad"] },
        },
        required: ["module", "strategy"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_sandbox_tests",
      description: "Execute the real node --test suite in the isolated sandbox (baseline reproduction or patched verification).",
      parameters: {
        type: "object",
        properties: {
          mode: { type: "string", enum: ["baseline", "patched"] },
        },
        required: ["mode"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_draft_pr",
      description: "Create a draft PR for human review from the verified isolated sandbox patch. Requires passing sandbox tests.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          rootCause: { type: "string" },
          summary: { type: "string" },
        },
        required: [],
        additionalProperties: false,
      },
    },
  },
] as const;

const ALLOWED_DATASETS = new Set(["collections", "calls", "policies"]);
const ALLOWED_SERVICES = new Set(["collection-dashboard", "dialer-service", "whatsapp-notifier", "ci-test-runner"]);
const ALLOWED_LEVELS = new Set<DemoLogLevel>(["INFO", "WARN", "ERROR"]);
const ALLOWED_MODULES = new Set<DemoModuleId>(["collection-dashboard", "dialer-policy", "whatsapp-notifier"]);
const ALLOWED_CHECKS = new Set<DemoCheckTarget>([
  "collection-dashboard-repro",
  "dialer-quiet-hours-check",
  "proposed-fix-validation",
]);

function assertObject(args: unknown): Record<string, unknown> {
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    throw new ToolAuthorizationError("INVALID_ARGUMENTS", "Tool arguments must be a JSON object.");
  }
  return args as Record<string, unknown>;
}

function assertAllowedKeys(input: Record<string, unknown>, allowedKeys: string[]) {
  for (const key of Object.keys(input)) {
    if (!allowedKeys.includes(key)) {
      throw new ToolAuthorizationError("INVALID_ARGUMENTS", `Unexpected argument "${key}".`);
    }
  }
}

function clampLimit(value: unknown, fallback = 5): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ToolAuthorizationError("INVALID_ARGUMENTS", "limit must be a finite number.");
  }
  return Math.max(1, Math.min(20, Math.floor(value)));
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new ToolAuthorizationError("INVALID_ARGUMENTS", `${field} must be a string.`);
  }
  return value.trim().slice(0, 120);
}

export function getAuthorizedToolCatalog() {
  return {
    authorizedTools: Object.values(AUTHORIZED_TOOL_POLICIES),
    blockedActions: DENIED_PRODUCTION_ACTIONS,
    liveSystemAccess: false,
  };
}

export async function executeAllowedTool(
  name: string,
  args: unknown,
  context: ToolExecutionContext = {},
): Promise<{ data: Record<string, unknown>; summary: ToolCallSummary; draftPr?: DraftPullRequest }> {
  const startedAt = Date.now();
  const auth = authorizeToolCall(name, context.actorRole ?? "ai_agent");
  if (!auth.authorized) {
    throw new ToolAuthorizationError("UNAUTHORIZED_TOOL", auth.reason);
  }

  const input = assertObject(args);
  const { policy, actorRole } = auth;

  let payload: Record<string, unknown>;
  let summaryText: string;
  let draftPr: DraftPullRequest | undefined;

  switch (name) {
    case "get_demo_dashboard_snapshot": {
      assertAllowedKeys(input, ["metric"]);
      if (input.metric !== "collections") {
        throw new ToolAuthorizationError("INVALID_ARGUMENTS", "metric must be 'collections'.");
      }
      const snapshot = computeCollectionDashboardSnapshot("2026-12-12");
      payload = { source: "demo_app.collection-dashboard", metric: "collections", ...snapshot };
      summaryText = `Demo dashboard (${snapshot.targetDate}): expected ₹${snapshot.expectedTotal.toLocaleString("en-IN")}, displayed ₹${snapshot.displayedTotal.toLocaleString("en-IN")} (missing ${snapshot.missingRecordIds.join(", ")}).`;
      break;
    }

    case "get_demo_call_policy": {
      assertAllowedKeys(input, []);
      const check = evaluateDialerPolicy("19:08");
      payload = { source: "demo_app.dialer-policy", ...check };
      summaryText = `Demo call policy (${check.policyId}): outbound calls blocked after ${check.blockedAfterLocalTime} local time; ${check.blockedCallsObserved} blocked attempts in sample records.`;
      break;
    }

    case "query_demo_records": {
      assertAllowedKeys(input, ["dataset", "status", "date", "limit"]);
      const dataset = optionalString(input.dataset, "dataset");
      if (!dataset || !ALLOWED_DATASETS.has(dataset)) {
        throw new ToolAuthorizationError("INVALID_ARGUMENTS", "dataset must be collections, calls, or policies.");
      }
      const status = optionalString(input.status, "status");
      const date = optionalString(input.date, "date");
      const limit = clampLimit(input.limit, 10);

      if (dataset === "collections") {
        const rows = collectionRecords
          .filter((row) => (!status || row.status === status) && (!date || row.businessDateIst === date))
          .slice(0, limit);
        payload = { dataset, totalMatched: rows.length, records: rows };
        summaryText = `Queried ${rows.length} demo collection record(s)${date ? ` for ${date}` : ""}${status ? ` (${status})` : ""}.`;
      } else if (dataset === "calls") {
        const rows = callAttemptRecords
          .filter((row) => !status || row.status === status)
          .slice(0, limit);
        payload = { dataset, totalMatched: rows.length, records: rows };
        summaryText = `Queried ${rows.length} demo call attempt record(s)${status ? ` (${status})` : ""}.`;
      } else {
        const rows = compliancePolicies.slice(0, limit);
        payload = { dataset, totalMatched: rows.length, records: rows };
        summaryText = `Queried ${rows.length} demo compliance policy record(s).`;
      }
      break;
    }

    case "search_demo_logs": {
      assertAllowedKeys(input, ["service", "level", "query", "limit"]);
      const service = optionalString(input.service, "service");
      if (service && !ALLOWED_SERVICES.has(service)) {
        throw new ToolAuthorizationError("INVALID_ARGUMENTS", "Invalid demo service filter.");
      }
      const level = optionalString(input.level, "level") as DemoLogLevel | undefined;
      if (level && !ALLOWED_LEVELS.has(level)) {
        throw new ToolAuthorizationError("INVALID_ARGUMENTS", "level must be INFO, WARN, or ERROR.");
      }
      const query = optionalString(input.query, "query")?.toLowerCase();
      const limit = clampLimit(input.limit, 5);

      const entries = demoAppLogs
        .filter((entry) => {
          if (service && entry.service !== service) return false;
          if (level && entry.level !== level) return false;
          if (query) {
            const haystack = `${entry.event} ${entry.message} ${JSON.stringify(entry.metadata)}`.toLowerCase();
            if (!haystack.includes(query)) return false;
          }
          return true;
        })
        .slice(0, limit);

      payload = { totalMatched: entries.length, logs: entries };
      summaryText = `Matched ${entries.length} demo log entry(s)${service ? ` in ${service}` : ""}${level ? ` [${level}]` : ""}.`;
      break;
    }

    case "inspect_demo_app_module": {
      assertAllowedKeys(input, ["module"]);
      const modName = optionalString(input.module, "module") as DemoModuleId | undefined;
      if (!modName || !ALLOWED_MODULES.has(modName)) {
        throw new ToolAuthorizationError("INVALID_ARGUMENTS", "module must be collection-dashboard, dialer-policy, or whatsapp-notifier.");
      }
      const mod = demoModules[modName];
      payload = { module: mod };
      summaryText = `Inspected ${mod.filePath} (${mod.invariants.length} invariants documented).`;
      break;
    }

    case "run_demo_reproduction": {
      assertAllowedKeys(input, ["target"]);
      const target = optionalString(input.target, "target") as DemoCheckTarget | undefined;
      if (!target || !ALLOWED_CHECKS.has(target)) {
        throw new ToolAuthorizationError("INVALID_ARGUMENTS", "Unsupported reproduction target.");
      }
      const result = runDemoCheck(target);
      payload = { check: result };
      summaryText = result.summary;
      break;
    }

    case "search_known_issues": {
      assertAllowedKeys(input, ["query", "limit"]);
      const query = optionalString(input.query, "query")?.toLowerCase();
      if (!query) {
        throw new ToolAuthorizationError("INVALID_ARGUMENTS", "query must be a non-empty string.");
      }
      const limit = clampLimit(input.limit, 5);
      const tokens = query.split(/\s+/).filter((token) => token.length >= 2);
      const matches = historicalKnowledgeRecords
        .filter((item) => {
          const haystack = `${item.title} ${item.area} ${item.summary} ${item.resolutionOrDecision} ${item.tags.join(" ")}`.toLowerCase();
          return tokens.some((token) => haystack.includes(token));
        })
        .slice(0, limit);

      payload = { totalMatched: matches.length, matches };
      summaryText = `Found ${matches.length} related historical knowledge record(s) for "${query}".`;
      break;
    }

    case "prepare_sandbox_patch": {
      assertAllowedKeys(input, ["module", "strategy"]);
      const mod = optionalString(input.module, "module");
      const strategy = optionalString(input.strategy, "strategy") as PatchStrategy | undefined;
      if (mod !== "collection-dashboard") {
        throw new ToolAuthorizationError("INVALID_ARGUMENTS", "module must be 'collection-dashboard'.");
      }
      if (strategy !== "use_business_date_ist" && strategy !== "remove_status_filter_bad") {
        throw new ToolAuthorizationError("INVALID_ARGUMENTS", "strategy must be 'use_business_date_ist' or 'remove_status_filter_bad'.");
      }
      const patch = await prepareIsolatedSandboxPatch(strategy, context.caseId);
      payload = { patch };
      summaryText = patch.summary;
      break;
    }

    case "run_sandbox_tests": {
      assertAllowedKeys(input, ["mode"]);
      const mode = optionalString(input.mode, "mode");
      if (mode !== "baseline" && mode !== "patched") {
        throw new ToolAuthorizationError("INVALID_ARGUMENTS", "mode must be 'baseline' or 'patched'.");
      }
      const testRun = await runIsolatedSandboxTests(mode, context.caseId);
      payload = { testRun };
      summaryText = testRun.summary;
      break;
    }

    case "create_draft_pr": {
      assertAllowedKeys(input, ["title", "rootCause", "summary"]);
      const title = optionalString(input.title, "title");
      const rootCause = optionalString(input.rootCause, "rootCause");
      const summary = optionalString(input.summary, "summary");
      try {
        draftPr = createDraftPullRequestFromSandbox({ title, rootCause, summary }, context.caseId);
      } catch (error) {
        throw new ToolAuthorizationError(
          "INVALID_ARGUMENTS",
          error instanceof Error ? error.message : "Draft PR precondition failed.",
        );
      }
      payload = { draftPr };
      summaryText = `Created draft PR ${draftPr.id} (${draftPr.branch} -> ${draftPr.baseBranch}) for human review; production untouched.`;
      break;
    }

    default:
      throw new ToolAuthorizationError("UNAUTHORIZED_TOOL", `Tool "${name}" is not authorized.`);
  }

  const durationMs = Math.max(1, Date.now() - startedAt);
  const data: Record<string, unknown> = {
    ...payload,
    liveSystemQueried: false,
    _authorization: {
      authorized: true,
      scope: policy.scope,
      target: policy.target,
      actorRole,
      caseId: context.caseId ?? null,
    },
  };

  return {
    data,
    draftPr,
    summary: {
      name,
      summary: summaryText,
      authorized: true,
      scope: policy.scope,
      target: policy.target,
      durationMs,
    },
  };
}

export function failedToolSummary(name: string, reason?: string): ToolCallSummary {
  return {
    name: name || "unknown_tool",
    summary: reason ?? "The authorized sandbox tool could not complete.",
    authorized: false,
    scope: "denied",
  };
}
