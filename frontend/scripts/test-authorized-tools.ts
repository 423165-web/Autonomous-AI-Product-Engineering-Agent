import test from "node:test";
import assert from "node:assert/strict";
import {
  ToolAuthorizationError,
  allowedTools,
  executeAllowedTool,
  getAuthorizedToolCatalog,
} from "@/lib/ai/tools";
import { runSandboxWorkflow } from "@/lib/workflow";

test("catalog exposes authorized tools and explicitly blocks production mutations", () => {
  const catalog = getAuthorizedToolCatalog();
  assert.equal(catalog.liveSystemAccess, false);
  assert.equal(catalog.authorizedTools.length, allowedTools.length);
  assert.ok(catalog.blockedActions.some((item) => item.name === "modify_production_code"));
  assert.ok(catalog.blockedActions.some((item) => item.name === "write_live_database"));
});

test("read-only demo dashboard tool computes reproducible ₹6,000 UTC vs IST discrepancy", () => {
  const result = executeAllowedTool("get_demo_dashboard_snapshot", { metric: "collections" });
  assert.equal(result.summary.authorized, true);
  assert.equal(result.summary.scope, "read_only");
  assert.equal(result.data.liveSystemQueried, false);
  assert.equal(result.data.displayedTotal, 118500);
  assert.equal(result.data.expectedTotal, 124500);
  assert.equal(result.data.difference, 6000);
  assert.deepEqual(result.data.missingRecordIds, ["COL-1004"]);
});

test("query_demo_records, search_demo_logs, inspect_demo_app_module, and search_known_issues return grounded demo evidence", () => {
  const records = executeAllowedTool("query_demo_records", { dataset: "collections", status: "settled", limit: 10 });
  assert.equal(records.data.totalMatched, 5);

  const logs = executeAllowedTool("search_demo_logs", { service: "dialer-service", query: "QUIET_HOURS_19_00" });
  assert.equal(logs.data.totalMatched, 2);

  const mod = executeAllowedTool("inspect_demo_app_module", { module: "collection-dashboard" });
  assert.ok((mod.data.module as { filePath: string }).filePath.includes("collection-dashboard.ts"));

  const knowledge = executeAllowedTool("search_known_issues", { query: "7 pm compliance" });
  assert.ok((knowledge.data.totalMatched as number) >= 1);
});

test("run_demo_reproduction reproduces dashboard bug and catches regression failure for Scenario 5", () => {
  const repro = executeAllowedTool("run_demo_reproduction", { target: "collection-dashboard-repro" });
  const check = repro.data.check as { reproduced: boolean; passed: boolean };
  assert.equal(check.reproduced, true);
  assert.equal(check.passed, false);

  const failedValidation = executeAllowedTool("run_demo_reproduction", { target: "proposed-fix-validation" });
  const failCheck = failedValidation.data.check as { passed: boolean; details: { includedInvalidRecord: string } };
  assert.equal(failCheck.passed, false);
  assert.equal(failCheck.details.includedInvalidRecord, "COL-1005");
});

test("authorization policy blocks production mutations, unknown tools, disallowed roles, and bad arguments", () => {
  assert.throws(
    () => executeAllowedTool("modify_production_code", {}),
    (err) => err instanceof ToolAuthorizationError && err.code === "UNAUTHORIZED_TOOL",
  );

  assert.throws(
    () => executeAllowedTool("unknown_shell_exec", {}),
    (err) => err instanceof ToolAuthorizationError && err.code === "UNAUTHORIZED_TOOL",
  );

  assert.throws(
    () => executeAllowedTool("search_demo_logs", { service: "dialer-service" }, { actorRole: "requester" }),
    (err) => err instanceof ToolAuthorizationError && err.code === "UNAUTHORIZED_TOOL",
  );

  assert.throws(
    () => executeAllowedTool("get_demo_dashboard_snapshot", { metric: "collections", extra: "bad" }),
    (err) => err instanceof ToolAuthorizationError && err.code === "INVALID_ARGUMENTS",
  );
});

test("sandbox workflow invokes authorized tools across mandatory scenarios", () => {
  const bugFlow = runSandboxWorkflow("The collection dashboard is showing incorrect numbers.", []);
  assert.equal(bugFlow.analysis.category, "Bug");
  assert.ok(bugFlow.toolCalls.length >= 2);
  assert.ok(bugFlow.toolCalls.every((call) => call.authorized === true));

  const complianceFlow = runSandboxWorkflow("The system is not allowing agents to call customers after 7 PM. Please fix this.", []);
  assert.equal(complianceFlow.analysis.category, "Configuration / operations");
  assert.ok(complianceFlow.toolCalls.some((call) => call.name === "get_demo_call_policy"));

  const failedFixFlow = runSandboxWorkflow("The proposed bug fix was made, but the test cases fail.", []);
  assert.equal(failedFixFlow.analysis.status, "Escalated");
  assert.ok(failedFixFlow.toolCalls.some((call) => call.name === "run_demo_reproduction"));
});
