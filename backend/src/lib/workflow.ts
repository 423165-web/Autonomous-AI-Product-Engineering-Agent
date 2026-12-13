import type { CaseAnalysis, Category, DraftPullRequest, Message, ToolCallSummary } from "@/lib/types";
import { executeAllowedTool, failedToolSummary } from "@/llm/tools";
import { applyProductDiscovery } from "@/lib/product-discovery";

function classify(text: string): Category {
  const value = text.toLowerCase();
  if (/duplicate|same issue|already reported/.test(value)) return "Possible duplicate";
  if (/after 7|7 pm|after hours|quiet.hours|configuration|config/.test(value)) return "Configuration / operations";
  if (/not working|incorrect|wrong number|error|broken|fail|slow|crash|bug|whatsapp/.test(value)) return "Bug";
  if (/improve|need ai|we need|add a|new feature|build a/.test(value)) return "Feature request";
  if (/existing|enhance|improve the current|make .* better/.test(value)) return "Enhancement";
  return "Needs more information";
}

async function runTool(
  toolCalls: ToolCallSummary[],
  evidence: string[],
  name: string,
  args: Record<string, unknown>,
  caseId?: string,
): Promise<{ data: Record<string, unknown>; draftPr?: DraftPullRequest } | null> {
  try {
    const result = await executeAllowedTool(name, args, { actorRole: "ai_agent", caseId });
    toolCalls.push(result.summary);
    evidence.push(result.summary.summary);
    return { data: result.data, draftPr: result.draftPr };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Authorized tool failed.";
    toolCalls.push(failedToolSummary(name, reason));
    return null;
  }
}

export async function runSandboxWorkflow(
  message: string,
  history: Message[],
  caseId?: string,
): Promise<{ analysis: CaseAnalysis; toolCalls: ToolCallSummary[] }> {
  const combined = [...history.filter((item) => item.role === "user").map((item) => item.content), message].join(" ");
  const value = combined.toLowerCase();
  let category = classify(combined);
  const hasSpecifics = /expected|actual|displayed|instead|after 7|7 pm|customer|agent|workflow|user|metric|period|date|example|screenshot|error|2026-12-12/.test(value);
  const questions: string[] = [];
  const evidence: string[] = [];
  const prd: string[] = [];
  const toolCalls: ToolCallSummary[] = [];
  let draftPr: DraftPullRequest | undefined;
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
    await runTool(toolCalls, evidence, "prepare_sandbox_patch", { module: "collection-dashboard", strategy: "remove_status_filter_bad" }, caseId);
    await runTool(toolCalls, evidence, "run_sandbox_tests", { mode: "patched" }, caseId);
    await runTool(toolCalls, evidence, "run_demo_reproduction", { target: "proposed-fix-validation" }, caseId);
    await runTool(toolCalls, evidence, "search_demo_logs", { service: "ci-test-runner", level: "ERROR", limit: 3 }, caseId);
    response = "The proposed fix did not pass its sandbox regression checks. I’m stopping the resolution attempt, keeping the failure evidence, and escalating for engineering review without creating a PR.";
    evidence.push("No code was deployed to production and no live database was modified.");
    nextAction = "Escalate with the failing regression test, attempted fix hypothesis, and investigation logs.";
    status = "Escalated";
  } else if (/after 7|7 pm|after hours|quiet.hours/.test(value)) {
    category = "Configuration / operations";
    await runTool(toolCalls, evidence, "get_demo_call_policy", {}, caseId);
    await runTool(toolCalls, evidence, "search_demo_logs", { service: "dialer-service", query: "QUIET_HOURS_19_00", limit: 3 }, caseId);
    await runTool(toolCalls, evidence, "search_known_issues", { query: "7 pm quiet hours compliance", limit: 2 }, caseId);
    response = "This is an intentional quiet-hours compliance guard rather than a software defect. Calls after 7 PM local time are blocked by rule QUIET_HOURS_19_00; confirm whether a compliance exception or timezone mapping check is needed.";
    questions.push("Which customer region or timezone is affected, and has Compliance approved an exception?");
    nextAction = "Confirm the compliance rule and affected timezone before routing to configuration or policy review.";
  } else if (/productivity|ai to improve agent|improve agent/.test(value)) {
    category = "Feature request";
    await runTool(toolCalls, evidence, "search_known_issues", { query: "agent productivity", limit: 3 }, caseId);
    response = "This is a product goal, but ‘improve productivity’ could mean several things. I checked historical discovery notes and will capture the desired outcome without assuming AI automation is the right solution.";
    const hasWorkflowDetail = /\b(?:call handling|post-call|disposition|customer lookup|data entry|collections|support|sales|recovery|workflow)\b/.test(value);
    const hasBaseline = /\b(?:baseline|currently|current\s+\w+\s+(?:takes|is|averages)|\d+\s*(?:minutes?|hours?))\b/.test(value);
    const hasSuccessMetric = /\b(?:success metric|measure success|target|goal|\d+\s*(?:%|percent|minutes?|hours?))\b/.test(value);
    if (!hasWorkflowDetail) questions.push("Which agent group and workflow are affected?");
    if (!hasBaseline && !hasSuccessMetric) questions.push("What is the current baseline, and what measurable outcome would count as success?");
    else if (!hasBaseline) questions.push("What is the current baseline for that outcome?");
    else if (!hasSuccessMetric) questions.push("What target or success metric should we use against that baseline?");
    prd.push("Problem: Improve agent productivity; the underlying workflow and measurable outcome must be confirmed before choosing a solution.");
    prd.push("Users and workflow: " + (hasWorkflowDetail ? "Requester supplied workflow context; confirm the affected agent group and scope." : "To be confirmed with the requester."));
    prd.push("Baseline and success metric: " + (hasBaseline && hasSuccessMetric ? "Requester supplied both; validate with stakeholders." : "Open discovery item; agree before implementation."));
    prd.push("Solution: Keep AI as a hypothesis and compare it with workflow or tooling changes after discovery.");
    nextAction = questions.length
      ? "Gather the remaining discovery details before selecting a solution."
      : "Review the discovery notes with stakeholders before selecting a solution.";
  } else if (/whatsapp/.test(value)) {
    category = "Bug";
    await runTool(toolCalls, evidence, "search_demo_logs", { service: "whatsapp-notifier", level: "ERROR", limit: 3 }, caseId);
    await runTool(toolCalls, evidence, "inspect_demo_app_module", { module: "whatsapp-notifier" }, caseId);
    response = "I found template parameter mismatch errors in the demo WhatsApp notifier logs. Please confirm which message campaign or customer segment stopped receiving messages.";
    questions.push("Which campaign or template is affected, and when did deliveries stop?");
    nextAction = "Verify the campaign template payload against the expected 3-variable schema in the sandbox.";
  } else if (/collection|dashboard|numbers/.test(value)) {
    category = "Bug";
    await runTool(toolCalls, evidence, "get_demo_dashboard_snapshot", { metric: "collections" }, caseId);
    await runTool(toolCalls, evidence, "search_demo_logs", { service: "collection-dashboard", query: "UTC", limit: 3 }, caseId);
    await runTool(toolCalls, evidence, "inspect_demo_app_module", { module: "collection-dashboard" }, caseId);
    await runTool(toolCalls, evidence, "run_demo_reproduction", { target: "collection-dashboard-repro" }, caseId);
    await runTool(toolCalls, evidence, "run_sandbox_tests", { mode: "baseline" }, caseId);

    const hasDateRange = /\b(?:20\d{2}-\d{2}-\d{2}|today|yesterday|last\s+\d+\s+days?|between\s+.{3,})\b/.test(value);
    const hasBranchFilter = /\b(?:all branches|across branches|branch(?:es)?\s+(?:filter|=|:|[a-z0-9-]+))\b/.test(value);
    const missingFilters: string[] = [];
    if (!hasDateRange) {
      questions.push("What date range was selected when you saw the mismatch?");
      missingFilters.push("the date range");
    }
    if (!hasBranchFilter) {
      questions.push("Which branch filter was selected?");
      missingFilters.push("the branch filter");
    }

    if (missingFilters.length) {
      response =
        "I reproduced the ₹6,000 collection discrepancy in the demo app: early-morning IST settlement COL-1004 was bucketed under the prior UTC date. Please provide " +
        missingFilters.join(" and ") +
        " so I can prepare an isolated sandbox fix and draft PR.";
      nextAction = "Gather the missing date range and branch filter, then patch and test in the isolated sandbox.";
    } else {
      await runTool(toolCalls, evidence, "prepare_sandbox_patch", { module: "collection-dashboard", strategy: "use_business_date_ist" }, caseId);
      const patchedRun = await runTool(toolCalls, evidence, "run_sandbox_tests", { mode: "patched" }, caseId);
      const patchedPassed = (patchedRun?.data.testRun as { passed?: boolean } | undefined)?.passed === true;

      if (patchedPassed) {
        const prResult = await runTool(
          toolCalls,
          evidence,
          "create_draft_pr",
          {
            title: "Fix collection dashboard daily rollup to use IST business date",
            rootCause: "computeDailyCollectionTotal sliced recordedAtUtc instead of businessDateIst, dropping early-morning IST settlements such as COL-1004 (₹6,000).",
            summary: "Updated collection-dashboard.ts in an isolated sandbox to filter settled rows by businessDateIst; all sandbox tests pass and production remains untouched.",
          },
          caseId,
        );
        draftPr = prResult?.draftPr;
        response =
          "I reproduced the ₹6,000 collection discrepancy and recorded the supplied date range and branch scope. I applied the fix in an isolated sandbox, verified that all 3 regression tests now pass, and opened Draft PR " +
          (draftPr?.id ?? "") +
          " for human review. No production code was modified.";
        nextAction = "Human engineer to review and approve the Draft PR before any merge to production.";
      } else {
        status = "Escalated";
        response = "I reproduced the discrepancy and recorded the supplied date range and branch scope, but the isolated sandbox tests failed after patching. Escalating for human engineering review.";
        nextAction = "Escalate the failing sandbox test output to engineering.";
      }
    }
  } else if (category === "Possible duplicate") {
    await runTool(toolCalls, evidence, "search_known_issues", { query: message, limit: 3 }, caseId);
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
      : { outcome: "ready_for_human_review", rationale: "The current information and sandbox verification are ready for human review." };

  const analysis: CaseAnalysis = {
      category,
      confidence: category === "Needs more information" ? 0.42 : hasSpecifics ? 0.88 : 0.72,
      response,
      questions,
      nextAction,
      evidence: evidence.slice(0, 8),
      prd,
      status,
      decision,
      ...(draftPr ? { draftPr } : {}),
  };

  return { analysis: applyProductDiscovery(analysis, [...history.filter((item) => item.role === "user").map((item) => item.content), message].join(" ")), toolCalls };
}

export async function analyzeCase(message: string, history: Message[]): Promise<CaseAnalysis> {
  return (await runSandboxWorkflow(message, history)).analysis;
}
