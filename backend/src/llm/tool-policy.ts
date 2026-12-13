import type { ToolActorRole, ToolScope } from "@/lib/types";

export type ToolTarget =
  | "demo_app"
  | "demo_logs"
  | "demo_records"
  | "demo_knowledge"
  | "isolated_sandbox"
  | "human_review_queue";

export type ToolPolicyRule = {
  name: string;
  scope: Exclude<ToolScope, "denied">;
  target: ToolTarget;
  allowedRoles: ToolActorRole[];
  description: string;
  requiresHumanApproval: false;
};

export const DENIED_PRODUCTION_ACTIONS = [
  {
    name: "modify_production_code",
    reason: "Production code changes require human engineering review and a pull request.",
  },
  {
    name: "write_live_database",
    reason: "Direct writes to production databases are blocked by authorization policy.",
  },
  {
    name: "override_compliance_policy",
    reason: "Compliance policies such as QUIET_HOURS_19_00 require explicit Compliance sign-off.",
  },
  {
    name: "create_external_ticket",
    reason: "External ticket creation requires human review in this workspace.",
  },
  {
    name: "merge_to_production",
    reason: "Merging or deploying changes to production requires explicit human engineer approval.",
  },
] as const;

export const AUTHORIZED_TOOL_POLICIES: Record<string, ToolPolicyRule> = {
  get_demo_dashboard_snapshot: {
    name: "get_demo_dashboard_snapshot",
    scope: "read_only",
    target: "demo_records",
    allowedRoles: ["ai_agent", "requester", "product_manager", "engineer"],
    description: "Read the demo collection dashboard computation and compare displayed vs expected totals.",
    requiresHumanApproval: false,
  },
  get_demo_call_policy: {
    name: "get_demo_call_policy",
    scope: "read_only",
    target: "demo_records",
    allowedRoles: ["ai_agent", "requester", "product_manager", "engineer"],
    description: "Read the demo dialer quiet-hours compliance policy and blocked-call counts.",
    requiresHumanApproval: false,
  },
  query_demo_records: {
    name: "query_demo_records",
    scope: "read_only",
    target: "demo_records",
    allowedRoles: ["ai_agent", "product_manager", "engineer"],
    description: "Query sample records (collections, calls, policies, knowledge) using bounded read-only filters.",
    requiresHumanApproval: false,
  },
  search_demo_logs: {
    name: "search_demo_logs",
    scope: "read_only",
    target: "demo_logs",
    allowedRoles: ["ai_agent", "engineer"],
    description: "Search structured demo application logs by service, severity level, or keyword.",
    requiresHumanApproval: false,
  },
  inspect_demo_app_module: {
    name: "inspect_demo_app_module",
    scope: "read_only",
    target: "demo_app",
    allowedRoles: ["ai_agent", "product_manager", "engineer"],
    description: "Inspect registered demo application module logic, owner, and invariants.",
    requiresHumanApproval: false,
  },
  run_demo_reproduction: {
    name: "run_demo_reproduction",
    scope: "sandbox_verify",
    target: "demo_app",
    allowedRoles: ["ai_agent", "engineer"],
    description: "Run deterministic sandbox verification checks without mutating code or production state.",
    requiresHumanApproval: false,
  },
  search_known_issues: {
    name: "search_known_issues",
    scope: "read_only",
    target: "demo_knowledge",
    allowedRoles: ["ai_agent", "requester", "product_manager", "engineer"],
    description: "Search historical bugs, PRDs, and organization business rules in the demo knowledge base.",
    requiresHumanApproval: false,
  },
  prepare_sandbox_patch: {
    name: "prepare_sandbox_patch",
    scope: "sandbox_write",
    target: "isolated_sandbox",
    allowedRoles: ["ai_agent", "engineer"],
    description: "Copy target module into an isolated .sandbox-runs directory and apply an allowlisted patch without touching production.",
    requiresHumanApproval: false,
  },
  run_sandbox_tests: {
    name: "run_sandbox_tests",
    scope: "sandbox_verify",
    target: "isolated_sandbox",
    allowedRoles: ["ai_agent", "engineer"],
    description: "Execute node --test against baseline or isolated patched sandbox code.",
    requiresHumanApproval: false,
  },
  create_draft_pr: {
    name: "create_draft_pr",
    scope: "draft_pr",
    target: "human_review_queue",
    allowedRoles: ["ai_agent", "engineer"],
    description: "Create a draft pull request for human review after isolated sandbox tests pass.",
    requiresHumanApproval: false,
  },
};

export type ToolAuthorizationResult =
  | { authorized: true; policy: ToolPolicyRule; actorRole: ToolActorRole }
  | { authorized: false; reason: string; actorRole: ToolActorRole };

export function authorizeToolCall(name: string, actorRole: ToolActorRole = "ai_agent"): ToolAuthorizationResult {
  const deniedAction = DENIED_PRODUCTION_ACTIONS.find((item) => item.name === name);
  if (deniedAction) {
    return { authorized: false, actorRole, reason: deniedAction.reason };
  }

  const policy = AUTHORIZED_TOOL_POLICIES[name];
  if (!policy) {
    return {
      authorized: false,
      actorRole,
      reason: `Tool "${name || "unknown"}" is not in the authorized tool registry.`,
    };
  }

  if (!policy.allowedRoles.includes(actorRole)) {
    return {
      authorized: false,
      actorRole,
      reason: `Role "${actorRole}" is not authorized to execute "${name}".`,
    };
  }

  return { authorized: true, policy, actorRole };
}
