import type { CaseAnalysis, Category, Message } from "@/lib/types";

const categories: Category[] = [
  "Bug",
  "Feature request",
  "Enhancement",
  "Configuration / operations",
  "Possible duplicate",
  "Needs more information",
];
const statuses: CaseAnalysis["status"][] = ["Gathering context", "Ready for review", "Escalated"];

const schema = {
  type: "object",
  additionalProperties: false,
  properties: {
    category: { type: "string", enum: categories },
    confidence: { type: "number" },
    response: { type: "string" },
    questions: { type: "array", items: { type: "string" } },
    nextAction: { type: "string" },
    evidence: { type: "array", items: { type: "string" } },
    prd: { type: "array", items: { type: "string" } },
    status: { type: "string", enum: statuses },
  },
  required: ["category", "confidence", "response", "questions", "nextAction", "evidence", "prd", "status"],
} as const;

const instructions = `You are the intake and triage assistant for an engineering team. Read the conversation and return one case analysis.
Ask only relevant, unanswered questions. Remember prior answers. Do not assume a proposed solution is the underlying need. Revisit classification when new context changes it. Preserve conflicting stakeholder statements and ask who can decide; never silently overwrite a prior agreement.
Classify as Bug, Feature request, Enhancement, Configuration / operations, Possible duplicate, or Needs more information. Explain the classification and confidence in plain language. Do not claim to have queried logs, databases, tickets, or code: no tools or company integrations are connected. Put evidence only when it appears in the conversation; otherwise return an empty evidence array. For product requests, draft concise problem, user, acceptance criteria, or success metric notes in prd and mark unknown details as to be confirmed. No production changes or tickets may be made by this system. Use status Gathering context while important questions remain, Ready for review when a human can review the proposed next step, or Escalated when the request cannot safely proceed.`;

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, 8) : [];
}

function validateAnalysis(value: unknown): CaseAnalysis {
  if (!isObject(value)) throw new Error("AI returned an invalid analysis.");
  if (!categories.includes(value.category as Category)) throw new Error("AI returned an unknown category.");
  if (!statuses.includes(value.status as CaseAnalysis["status"])) throw new Error("AI returned an unknown status.");
  if (typeof value.response !== "string" || typeof value.nextAction !== "string" || typeof value.confidence !== "number") {
    throw new Error("AI returned an incomplete analysis.");
  }
  return {
    category: value.category as Category,
    confidence: Math.max(0, Math.min(1, value.confidence)),
    response: value.response.slice(0, 2400),
    questions: stringList(value.questions),
    nextAction: value.nextAction.slice(0, 1200),
    evidence: stringList(value.evidence),
    prd: stringList(value.prd),
    status: value.status as CaseAnalysis["status"],
  };
}

function extractOutputText(payload: unknown): string {
  if (!isObject(payload) || !Array.isArray(payload.output)) throw new Error("AI returned no output.");
  for (const item of payload.output) {
    if (!isObject(item) || !Array.isArray(item.content)) continue;
    for (const content of item.content) {
      if (isObject(content) && content.type === "output_text" && typeof content.text === "string") return content.text;
      if (isObject(content) && content.type === "refusal") throw new Error("The AI declined to analyze this request.");
    }
  }
  throw new Error("AI returned no structured text.");
}

export async function analyzeWithOpenAI(messages: Message[]): Promise<CaseAnalysis | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const conversation = messages.slice(-20).map((message) => ({
    role: message.role,
    content: message.content.slice(0, 2000),
  }));
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-6.3-astra",
      instructions,
      input: conversation,
      max_output_tokens: 1200,
      text: {
        format: {
          type: "json_schema",
          name: "case_analysis",
          strict: true,
          schema,
        },
      },
    }),
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    console.error("OpenAI request failed with status", response.status);
    throw new Error("AI analysis is unavailable. Check the server configuration and try again.");
  }

  const payload: unknown = await response.json();
  return validateAnalysis(JSON.parse(extractOutputText(payload)) as unknown);
}
