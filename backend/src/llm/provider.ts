import type { CaseAnalysis, CaseDecision, Category, DraftPullRequest, Message, ToolCallSummary } from "@/lib/types";
import {
  ToolAuthorizationError,
  allowedTools,
  executeAllowedTool,
  failedToolSummary,
} from "@/llm/tools";

const categories: Category[] = ["Bug", "Feature request", "Enhancement", "Configuration / operations", "Possible duplicate", "Needs more information"];
const statuses: CaseAnalysis["status"][] = ["Gathering context", "Ready for review", "Escalated"];
const outcomes: CaseDecision["outcome"][] = ["ask_for_context", "ready_for_human_review", "escalate"];
const schema = {
  type: "object", additionalProperties: false,
  properties: {
    category: { type: "string", enum: categories }, confidence: { type: "number" },
    response: { type: "string" }, questions: { type: "array", items: { type: "string" } },
    nextAction: { type: "string" }, evidence: { type: "array", items: { type: "string" } },
    prd: { type: "array", items: { type: "string" } }, status: { type: "string", enum: statuses },
    decision: {
      type: "object", additionalProperties: false,
      properties: { outcome: { type: "string", enum: outcomes }, rationale: { type: "string" } },
      required: ["outcome", "rationale"],
    },
  },
  required: ["category", "confidence", "response", "questions", "nextAction", "evidence", "prd", "status", "decision"],
} as const;

const instructions = [
  "You are an engineering intake assistant. Return a structured case analysis and decision.",
  "Answer the user's explicit question directly first. If an authorized read-only tool can answer it, use that tool and summarize its actual result. Do not ask permission to use an already-authorized tool.",
  "Ask only relevant unanswered questions needed for a next decision. Do not ask clarification questions for a simple informational request when tool evidence is enough. Preserve conflicting stakeholder statements and ask who decides. Do not assume a proposed solution is the underlying need.",
  "For requests to investigate, inspect, check, or search app data, call the applicable authorized sandbox tool before making factual claims. Do not claim to have checked data unless the tool returned it. Evidence must come from the conversation or an authorized sandbox tool result. Authorized tools operate strictly on the demo app, logs, sample records, and an isolated .sandbox-runs directory. Never claim a live production system or live database was queried or modified.",
  "When a collection-dashboard bug has sufficient context (date range and branch filter confirmed), reproduce it with run_sandbox_tests (mode='baseline'), prepare a fix in the isolated sandbox with prepare_sandbox_patch, verify with run_sandbox_tests (mode='patched'), and if tests pass call create_draft_pr for human review.",
  "Use ask_for_context while important questions remain, ready_for_human_review when a person can review the next step, or escalate when it cannot safely proceed. No production changes or external tickets may be made.",
  "For product requests, write concise PRD notes and mark unknowns to be confirmed.",
].join(" ");

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function list(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, 8) : [];
}
function validateAnalysis(value: unknown): CaseAnalysis {
  if (!isObject(value) || !categories.includes(value.category as Category) ||
      !statuses.includes(value.status as CaseAnalysis["status"]) ||
      typeof value.response !== "string" || typeof value.nextAction !== "string" || typeof value.confidence !== "number" ||
      !isObject(value.decision) || !outcomes.includes(value.decision.outcome as CaseDecision["outcome"]) ||
      typeof value.decision.rationale !== "string") throw new Error("Ollama returned an invalid structured analysis.");
  const questions = list(value.questions);
  const status = value.status as CaseAnalysis["status"];
  const expectedOutcome = status === "Escalated" ? "escalate" : questions.length > 0 ? "ask_for_context" : "ready_for_human_review";
  const rationale = value.decision.outcome === expectedOutcome
    ? value.decision.rationale.slice(0, 1200)
    : status === "Escalated"
      ? "This request needs human investigation before it can safely proceed."
      : questions.length > 0
        ? "Important context is still missing, so ask before recommending implementation."
        : "There is enough context to prepare a human-reviewed next step.";
  return {
    category: value.category as Category, confidence: Math.max(0, Math.min(1, value.confidence)),
    response: value.response.slice(0, 2400), questions,
    nextAction: value.nextAction.slice(0, 1200), evidence: list(value.evidence), prd: list(value.prd),
    status,
    decision: { outcome: expectedOutcome, rationale },
  };
}
function getAssistantMessage(payload: unknown): Record<string, unknown> {
  if (!isObject(payload) || !isObject(payload.message)) throw new Error("Ollama returned no chat message.");
  return payload.message;
}
function parseArguments(value: unknown): unknown {
  if (typeof value === "string") return JSON.parse(value) as unknown;
  return value;
}
async function request(
  messages: unknown[],
  options: { tools?: boolean; structured?: boolean } = {},
): Promise<unknown> {
  const baseUrl = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const model = process.env.OLLAMA_MODEL || "qwen2.5:3b";
  let response: Response;
  try {
    response = await fetch(baseUrl + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        options: { temperature: 0, num_predict: 512 },
        ...(options.tools ? { tools: allowedTools } : {}),
        ...(options.structured ? { format: schema } : {}),
      }),
      signal: AbortSignal.timeout(300000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error("The local Ollama model took too long to respond. Try a shorter request or a faster local model.");
    }
    console.error("Could not reach local Ollama", error);
    throw new Error("Could not reach local Ollama. Start Ollama and make sure the selected model is available.");
  }
  if (!response.ok) {
    console.error("Ollama request failed with status", response.status);
    throw new Error("Ollama could not analyze this request. Check the local model and Ollama server.");
  }
  return response.json();
}

export async function analyzeWithOllama(
  messages: Message[],
  caseId?: string,
): Promise<{ analysis: CaseAnalysis; toolCalls: ToolCallSummary[] }> {
  const history: unknown[] = [
    { role: "system", content: instructions },
    ...messages.slice(-20).map((item) => ({ role: item.role, content: item.content.slice(0, 2000) })),
  ];
  const toolCalls: ToolCallSummary[] = [];
  let latestDraftPr: DraftPullRequest | undefined;

  for (let round = 0; round <= 5; round += 1) {
    // Keep tool selection separate from JSON-schema formatting. The local Ollama
    // model can then return native tool_calls before we constrain the final JSON.
    const assistant = getAssistantMessage(await request(history, { tools: true }));
    const calls = Array.isArray(assistant.tool_calls) ? assistant.tool_calls : [];
    if (calls.length === 0) {
      history.push(assistant);
      const finalHistory = [
        {
          role: "system",
          content: "Produce the final case analysis using the full conversation and any tool results below. Answer the user's explicit request directly from tool results before listing open questions. Do not claim that an investigation occurred without tool output. Return only the required JSON object.",
        },
        ...history,
      ];
      const finalAssistant = getAssistantMessage(await request(finalHistory, { structured: true }));
      if (typeof finalAssistant.content !== "string") throw new Error("Ollama returned no structured analysis.");
      const analysis = validateAnalysis(JSON.parse(finalAssistant.content) as unknown);
      if (latestDraftPr) analysis.draftPr = latestDraftPr;
      return { analysis, toolCalls };
    }

    if (round === 5 || toolCalls.length + calls.length > 8) {
      throw new Error("Ollama requested more tool calls than this workflow allows.");
    }
    history.push(assistant);
    for (const item of calls) {
      const call = isObject(item) && isObject(item.function) ? item.function : {};
      const name = typeof call.name === "string" ? call.name : "";
      try {
        const result = await executeAllowedTool(name, parseArguments(call.arguments), {
          actorRole: "ai_agent",
          caseId,
        });
        toolCalls.push(result.summary);
        if (result.draftPr) latestDraftPr = result.draftPr;
        history.push({ role: "tool", tool_name: name, content: JSON.stringify(result.data) });
      } catch (error) {
        const reason = error instanceof ToolAuthorizationError
          ? error.message
          : "Authorized sandbox tool unavailable.";
        toolCalls.push(failedToolSummary(name, reason));
        history.push({ role: "tool", tool_name: name || "unknown_tool", content: JSON.stringify({ error: reason, authorized: false }) });
      }
    }
  }
  throw new Error("Ollama did not return a final case analysis.");
}