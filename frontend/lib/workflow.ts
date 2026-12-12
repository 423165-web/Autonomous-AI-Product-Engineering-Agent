import type { CaseAnalysis, Category, Message, ToolCallSummary } from "@/lib/types";
import { executeAllowedTool, failedToolSummary } from "@/lib/ai/tools";

function classify(text: string): Category {
  const value = text.toLowerCase();
  if (/duplicate|same issue|already reported/.test(value)) return "Possible duplicate";
  if (/after 7|7 pm|after hours|quiet.hours|configuration|config/.test(value)) return "Configuration / operations";
  if (/not working|incorrect|wrong number|error|broken|fail|slow|crash|bug|whatsapp/.test(value)) return "Bug";
  if (/improve|need ai|we need|add a|new feature|build a/.test(value)) return "Feature request";
  if (/existing|enhance|improve the current|make .* better/.test(value)) return "Enhancement";
  return "Needs more information";
}

function runTool(
  toolCalls: ToolCallSummary[],
  evidence: string[],
  name: string,
  args: Record<string, unknown>,
  caseId?: string,
) {
  try {
    const result = executeAllowedTool(name, args, { actorRole: "ai_agent", caseId });
    toolCalls.push(result.summary);
    evidence.push(result.summary.summary);
    return result.data;
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Authorized tool failed.";
    toolCalls.push(failedToolSummary(name, reason));
    return null;
  }
}

export function runSandboxWorkflow(
  message: string,
  history: Message[],
  caseId?: string,
): { analysis: CaseAnalysis; toolCalls: ToolCallSummary[] } {
  const combined = [...history.map((item) => item.content), message].join(" ");
  const value = combined.toLowerCase();
  let category = classify(combined);
  const hasSpecifics = /expected|actual|displayed|instead|after 7|7 pm|customer|agent|workflow|user|metric|period|date|example|screenshot|error|2026-12-12/.test(value);
  const questions: string[] = [];
  const evidence: string[] = [];
  const prd: string[] = [];
  const toolCalls: ToolCallSummary[] = [];
  let nextAction = "Clarify the request before choosing an implementation path.";
  let status: CaseAnalysis["status"] = "Gathering context";
  let response = "I’ve recorded the request. I need a little more context before I can recommend a safe next step.";

  if (/two stakeholders|conflict|contradict|disagree|different requirement/.test(value)) {
    category = "Needs more information";
    response = "I found conflicting stakeholder input. I’ll preserve both statements and ask the owners to resolve the decision before changing the requirement.";
    questions.push("Who owns the final decision, and which user outcome should take priority?");
    evidence.push("Both stakeholder statements remain in the conversation history; neither has been silently overwritten.");
    nextAction = "Request stakeholder decision, then update the requirement with the decision recorded.";
  } else if (/test fail|tests fail|test cases fail|failing test/.test(value)) {
    category = "Bug";
    runTool(toolCalls, evidence, "run_demo_reproduction", { target: "proposed-fix-validation" }, caseId);
    runTool(toolCalls, evidence, "search_demo_logs", { service: "ci-test-runner", level: "ERROR", limit: 3 }, caseId);
    response = "The proposed fix did not pass its sandbox regression checks. I’m stopping the resolution attempt, keeping the failure evidence, and escalating for engineering review.";
    evidence.push("No code was deployed to production and no live database was modified.");
    nextAction = "Escalate with the failing regression test, attempted fix hypothesis, and investigation logs.";
    status = "Escalated";
  } else if (/after 7|7 pm|after hours|quiet.hours/.test(value)) {
    category = "Configuration / operations";
    runTool(toolCalls, evidence, "get_demo_call_policy", {}, caseId);
    runTool(toolCalls, evidence, "search_demo_logs", { service: "dialer-service", query: "QUIET_HOURS_19_00", limit: 3 }, caseId);
    runTool(toolCalls, evidence, "search_known_issues", { query: "7 pm quiet hours compliance", limit: 2 }, caseId);
    response = "This is an intentional quiet-hours compliance guard rather than a software defect. Calls after 7 PM local time are blocked by rule QUIET_HOURS_19_00; confirm whether a compliance exception or timezone mapping check is needed.";
    questions.push("Which customer region or timezone is affected, and has Compliance approved an exception?");
    nextAction = "Confirm the compliance rule and affected timezone before routing to configuration or policy review.";
  } else if (/productivity|ai to improve agent|improve agent/.test(value)) {
    category = "Feature request";
    runTool(toolCalls, evidence, "search_known_issues", { query: "agent productivity", limit: 3 }, caseId);
    response = "This is a product goal, but ‘improve productivity’ could mean several things. I checked historical discovery notes and will capture the desired outcome without assuming AI automation is the right solution.";
    questions.push("Which agents and workflow are affected, and what measurable outcome should improve?");
    questions.push("What is the current baseline and how will you measure success?");
    prd.push("Problem: Agent productivity is below the desired level; the affected workflow and baseline are still to be confirmed.");
    prd.push("Users: To be confirmed with the requester.");
    prd.push("Acceptance criteria: Define a measurable improvement against the agreed baseline; do not prescribe an AI solution before validating the need.");
    nextAction = "Gather user, workflow, baseline, and success metric; then review the PRD with stakeholders.";
  } else if (/whatsapp/.test(value)) {
    category = "Bug";
    runTool(toolCalls, evidence, "search_demo_logs", { service: "whatsapp-notifier", level: "ERROR", limit: 3 }, caseId);
    runTool(toolCalls, evidence, "inspect_demo_app_module", { module: "whatsapp-notifier" }, caseId);
    response = "I found template parameter mismatch errors in the demo WhatsApp notifier logs. Please confirm which message campaign or customer segment stopped receiving messages.";
    questions.push("Which campaign or template is affected, and when did deliveries stop?");
    nextAction = "Verify the campaign template payload against the expected 3-variable schema in the sandbox.";
  } else if (/collection|dashboard|numbers/.test(value)) {
    category = "Bug";
    runTool(toolCalls, evidence, "get_demo_dashboard_snapshot", { metric: "collections" }, caseId);
    runTool(toolCalls, evidence, "search_demo_logs", { service: "collection-dashboard", query: "UTC", limit: 3 }, caseId);
    runTool(toolCalls, evidence, "run_demo_reproduction", { target: "collection-dashboard-repro" }, caseId);
    response = hasSpecifics
      ? "I reproduced a ₹6,000 collection discrepancy in the demo app: early-morning IST settlement COL-1004 was bucketed under the prior UTC date. Confirm the date range and filters you used before preparing a PR."
      : "I reproduced a ₹6,000 mismatch in the demo collection dashboard caused by UTC vs IST date bucketing on COL-1004. Please share the date range, expected total, and displayed total you observed.";
    questions.push("What date range and branch filters were selected when you saw the mismatch?");
    nextAction = "Review the UTC vs IST bucketing root cause in collection-dashboard.ts and prepare a PR for human approval.";
  } else if (category === "Possible duplicate") {
    runTool(toolCalls, evidence, "search_known_issues", { query: message, limit: 3 }, caseId);
    response = "This may match an existing historical issue in the knowledge base. I’ll keep it flagged as a possible duplicate until a human confirms the match.";
    nextAction = "Review matched historical records and confirm whether to link this case.";
  } else if (category === "Feature request" || category === "Enhancement") {
    response = "This sounds like a product request. I’ll clarify the user problem and intended result before turning the proposed solution into a requirement.";
    questions.push("Who is affected, what are they trying to accomplish, and what would success look like?");
    prd.push("Problem and affected users: To be confirmed.");
    prd.push("Acceptance criteria and success metric: To be agreed with stakeholders.");
    nextAction = "Gather the user problem and success measure, then prepare a reviewable PRD.";
  } else {
    questions.push("What were you trying to do, what happened instead, and who is affected?");
  }

  if (questions.length === 0 && status !== "Escalated") {
    status = "Ready for review";
  }

  const decision: CaseAnalysis["decision"] = status === "Escalated"
    ? { outcome: "escalate", rationale: "A failed validation needs a human investigation before this can proceed." }
    : questions.length > 0
      ? { outcome: "ask_for_context", rationale: "Important context is still missing, so ask before recommending implementation." }
      : { outcome: "ready_for_human_review", rationale: "The current information is enough to prepare a human-reviewed next step." };

  return {
    analysis: {
      category,
      confidence: category === "Needs more information" ? 0.42 : hasSpecifics ? 0.85 : 0.72,
      response,
      questions,
      nextAction,
      evidence: evidence.slice(0, 8),
      prd,
      status,
      decision,
    },
    toolCalls,
  };
}

export function analyzeCase(message: string, history: Message[]): CaseAnalysis {
  return runSandboxWorkflow(message, history).analysis;
}
