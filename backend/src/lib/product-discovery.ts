import type { CaseAnalysis, ProductDiscovery } from "@/lib/types";

type DiscoveryKey = keyof ProductDiscovery;

type DiscoverySpec = { key: DiscoveryKey; cues: RegExp; question: string };

const specs: DiscoverySpec[] = [

  { key: "affectedUsers", cues: /affected users?|used by|for (?:the )?(?:agents?|customers?|users?|operators?|admins?|support team|sales team)|(?:support|sales|operations|field|call center|collections) agents?|(?:agents?|customers?|users?) who/i, question: "Who are the affected users or teams?" },

  { key: "workflow", cues: /workflow|process|steps?|call handling|post-call|customer lookup|data entry|collections|support flow|sales flow|recovery flow/i, question: "What workflow are they trying to complete, and where does it cause friction?" },

  { key: "baseline", cues: /baseline|current average|today it takes|takes \d|spend \d|\d+\s*(?:minutes?|hours?) per|per (?:day|week|month)|current rate|current.{0,30}\d|currently.{0,30}\d/i, question: "What is the current baseline (for example, time, volume, error rate, or cost)?" },

  { key: "successMetrics", cues: /success metric|measure success|target|goal|reduce by|increase by|improve by|\d+\s*(?:%|percent)/i, question: "Which measurable success metric and target should we use?" },

  { key: "alternatives", cues: /alternative|instead of|other options|manual change|workflow change|non-ai|without ai|compared with/i, question: "What alternatives have been considered, including a non-AI option?" },

  { key: "dependencies", cues: /depend|integrat|requires?|needs? access|approval from|crm|api|database|third.party|vendor/i, question: "What systems, data, teams, or approvals does this depend on?" },

  { key: "edgeCases", cues: /edge case|exception|failure|fails|low confidence|unavailable|offline|timeout|duplicate|language|when .* (?:cannot|fails|is missing)|if .{1,50} (?:fails|missing|unavailable|cannot)/i, question: "Which edge cases, exceptions, or failure conditions must be handled?" },

  { key: "acceptanceCriteria", cues: /acceptance criteria|must (?:be|work|allow|show|support)|should (?:be|work|allow|show|support)|given .+ when .+ then|done when|considered complete/i, question: "What acceptance criteria must pass for this to be considered complete?" },

];

export function buildProductDiscovery(text: string): { productDiscovery: ProductDiscovery; questions: string[] } {

  const sentences = text.split(/(?<=[.!?;\n])\s+/).map((part) => part.trim()).filter(Boolean);

  const productDiscovery = Object.fromEntries(specs.map(({ key, cues }) => {

    const details = sentences
      .filter((sentence) => cues.test(sentence) && !/\b(?:do not know|don't know|unknown|not sure|not yet|to be determined|\btbd\b|need to ask)\b/i.test(sentence))
      .slice(-3);

    return [key, { status: details.length ? "answered" : "open", details }];

  })) as ProductDiscovery;

  const questions = specs

    .filter(({ key }) => productDiscovery[key].status === "open")

    .map(({ question }) => question);

  return { productDiscovery, questions };

}

export function applyProductDiscovery(analysis: CaseAnalysis, text: string): CaseAnalysis {

  if (analysis.category !== "Feature request" && analysis.category !== "Enhancement") return analysis;

  const { productDiscovery, questions } = buildProductDiscovery(text);

  const allAnswered = questions.length === 0;

  const prd = [

    "Problem: " + (productDiscovery.affectedUsers.details[0] ?? "To be confirmed during discovery."),

    "Affected users: " + (productDiscovery.affectedUsers.details.join(" ") || "Open question."),

    "Workflow: " + (productDiscovery.workflow.details.join(" ") || "Open question."),

    "Baseline: " + (productDiscovery.baseline.details.join(" ") || "Open question."),

    "Success metrics: " + (productDiscovery.successMetrics.details.join(" ") || "Open question."),

    "Alternatives: " + (productDiscovery.alternatives.details.join(" ") || "Compare AI with workflow and tooling changes during discovery."),

    "Dependencies: " + (productDiscovery.dependencies.details.join(" ") || "Open question."),

    "Edge cases: " + (productDiscovery.edgeCases.details.join(" ") || "Open question."),

    "Acceptance criteria: " + (productDiscovery.acceptanceCriteria.details.join(" ") || "Open question."),

  ];

  return {

    ...analysis,

    productDiscovery,

    questions,

    prd,

    status: allAnswered ? "Ready for review" : "Gathering context",

    decision: allAnswered

      ? { outcome: "ready_for_human_review", rationale: "All product discovery areas have input and are ready for human validation." }

      : { outcome: "ask_for_context", rationale: "Product discovery is incomplete; keep the remaining questions visible before review." },

    nextAction: allAnswered

      ? "Review the completed discovery with stakeholders, confirm the alternatives and acceptance criteria, then prepare an implementation ticket."

      : "Gather the open discovery details shown on the case brief before choosing a solution or preparing an implementation ticket.",

    response: allAnswered

      ? "The discovery brief now captures users, workflow, baseline, success metrics, alternatives, dependencies, edge cases, and acceptance criteria. Please have stakeholders validate it before implementation."

      : "I have saved the details provided so far. The case brief shows each discovery area and keeps unanswered items open; please add the missing information before we choose a solution.",

  };

}

