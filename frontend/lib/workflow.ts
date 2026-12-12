import type { CaseAnalysis, Category, Message } from "@/lib/types";

const examples = [
  "Dashboard sandbox: expected collection total is ₹1,24,500; displayed total is ₹1,18,500.",
  "Call policy sandbox: calling after 7 PM is blocked by a configured quiet-hours rule. Confirm the policy before treating this as a defect.",
  "No production systems are connected. Evidence shown here is sample data for the assignment demo.",
];

function classify(text: string): Category {
  const value = text.toLowerCase();
  if (/duplicate|same issue|already reported/.test(value)) return "Possible duplicate";
  if (/after 7|7 pm|after hours|quiet.hours|configuration|config/.test(value)) return "Configuration / operations";
  if (/not working|incorrect|wrong number|error|broken|fail|slow|crash|bug/.test(value)) return "Bug";
  if (/improve|need ai|we need|add a|new feature|build a/.test(value)) return "Feature request";
  if (/existing|enhance|improve the current|make .* better/.test(value)) return "Enhancement";
  return "Needs more information";
}

export function analyzeCase(message: string, history: Message[]): CaseAnalysis {
  const combined = [...history.map((item) => item.content), message].join(" ");
  const value = combined.toLowerCase();
  let category = classify(combined);
  const hasSpecifics = /expected|actual|displayed|instead|after 7|7 pm|customer|agent|workflow|user|metric|period|date|example|screenshot|error/.test(value);
  const questions: string[] = [];
  const evidence: string[] = [];
  const prd: string[] = [];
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
    response = "The proposed fix did not pass its checks. I’m stopping the resolution attempt, keeping the failure evidence, and escalating for another investigation.";
    evidence.push("Demo test result: validation failed. No code was deployed or production data changed.");
    nextAction = "Escalate with the failing check, attempted fix, and investigation history.";
    status = "Escalated";
  } else if (/after 7|7 pm|after hours|quiet.hours/.test(value)) {
    category = "Configuration / operations";
    response = "This may be an intentional quiet-hours policy or a configuration issue, rather than a software bug. The demo policy blocks calls after 7 PM; confirm the applicable business rule before changing it.";
    evidence.push("Sample policy: calls are blocked after 7 PM. This is demo data, not a live policy lookup.");
    questions.push("Which region or policy applies, and should agents be allowed to call after 7 PM?");
    nextAction = "Confirm the compliance rule, then route to configuration or bug investigation.";
  } else if (/productivity|ai to improve agent|improve agent/.test(value)) {
    category = "Feature request";
    response = "This is a product goal, but ‘improve productivity’ could mean several things. I’ll capture the desired outcome without assuming that AI automation is the right solution.";
    questions.push("Which agents and workflow are affected, and what measurable outcome should improve?");
    questions.push("What is the current baseline and how will you measure success?");
    prd.push("Problem: Agent productivity is below the desired level; the affected workflow and baseline are still to be confirmed.");
    prd.push("Users: To be confirmed with the requester.");
    prd.push("Acceptance criteria: Define a measurable improvement against the agreed baseline; do not prescribe an AI solution before validating the need.");
    nextAction = "Gather user, workflow, baseline, and success metric; then review the PRD with stakeholders.";
  } else if (/collection|dashboard|numbers/.test(value)) {
    category = "Bug";
    response = hasSpecifics
      ? "This looks like a possible data or dashboard defect. I checked the assignment sandbox sample and found a mismatch; please confirm the time period and source so the evidence is comparable."
      : "This looks like a possible dashboard defect, but I can’t verify the mismatch yet. Please share the date range, expected total, displayed total, and one example record.";
    evidence.push(examples[0], examples[2]);
    questions.push("What date range and filters were selected, and what total did you expect versus see?");
    nextAction = "Compare the selected dashboard period and filters against the source records in the sandbox.";
  } else if (category === "Possible duplicate") {
    response = "This may match an existing request. I’ll keep it as a possible duplicate until a human confirms the match.";
    evidence.push("Duplicate matching is not connected to a historical ticket system in this MVP.");
    nextAction = "Search connected issue history, then link the case if a human confirms the match.";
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

  return {
    category,
    confidence: category === "Needs more information" ? 0.42 : hasSpecifics ? 0.82 : 0.66,
    response,
    questions,
    nextAction,
    evidence,
    prd,
    status,
  };
}
