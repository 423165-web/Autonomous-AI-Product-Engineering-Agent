import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { analyzeWithOllama } from "@/llm/provider";
import { runSandboxWorkflow } from "@/lib/workflow";
import { databaseConfigured } from "@/lib/db/pool";
import { getCase, listCases, saveCase } from "@/lib/case-store";
import type { CaseAnalysis, CaseEvent, Message, ToolCallSummary } from "@/lib/types";

const router = Router();

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function cleanHistory(value: unknown): Message[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Message =>
      isObject(item) &&
      (item.role === "assistant" || item.role === "user") &&
      typeof item.content === "string",
    )
    .slice(-20)
    .map((item) => ({ role: item.role, content: item.content.slice(0, 2000) }));
}

function makeEvent(type: CaseEvent["type"], summary: string): CaseEvent {
  return { id: randomUUID(), at: new Date().toISOString(), type, summary };
}

router.get("/", async (_request: Request, response: Response) => {
  try {
    const records = await listCases();
    response.json({
      storage: databaseConfigured() ? "postgres" : "local",
      cases: records.map(({ id, createdAt, updatedAt, analysis, events }) => ({
        id, createdAt, updatedAt, category: analysis.category, status: analysis.status, events,
      })),
    });
  } catch (error) {
    console.error("Could not list cases", error);
    response.status(500).json({ error: "Could not load saved cases." });
  }
});

router.get("/:caseId", async (request: Request, response: Response) => {
  const routeCaseId = request.params.caseId;
  const record = await getCase(Array.isArray(routeCaseId) ? routeCaseId[0] : routeCaseId);
  if (!record) {
    response.status(404).json({ error: "Saved case not found." });
    return;
  }
  response.json(record);
});

router.post("/", async (request: Request, response: Response) => {
  try {
    const body: unknown = request.body;
    if (!isObject(body) || typeof body.message !== "string" || !body.message.trim()) {
      response.status(400).json({ error: "Enter a non-empty message." });
      return;
    }

    const message = body.message.trim();
    if (message.length > 5000) {
      response.status(413).json({ error: "Please keep each message under 5,000 characters." });
      return;
    }

    const caseId = typeof body.caseId === "string" ? body.caseId : null;
    if (caseId && !/^[0-9a-f-]{36}$/i.test(caseId)) {
      response.status(400).json({ error: "Invalid case ID." });
      return;
    }

    const existing = caseId ? await getCase(caseId) : null;
    if (caseId && !existing) {
      response.status(404).json({ error: "Saved case not found." });
      return;
    }

    const priorMessages = existing?.messages ?? cleanHistory(body.history);
    const conversation: Message[] = [...priorMessages, { role: "user", content: message }];
    let mode: "ollama" | "sandbox" = "ollama";
    let providerWarning: string | null = null;
    let analysis: CaseAnalysis;
    let toolCalls: ToolCallSummary[] = [];

    try {
      const result = await analyzeWithOllama(conversation, caseId ?? undefined);
      if (result) {
        analysis = result.analysis;
        toolCalls = result.toolCalls;
      } else {
        mode = "sandbox";
        const fallback = runSandboxWorkflow(message, priorMessages, caseId ?? undefined);
        analysis = fallback.analysis;
        toolCalls = fallback.toolCalls;
      }
    } catch (error) {
      console.error("Ollama analysis failed; using sandbox workflow", error);
      mode = "sandbox";
      providerWarning = "Local Ollama could not complete the analysis, so this response uses the sandbox workflow.";
      const fallback = runSandboxWorkflow(message, priorMessages, caseId ?? undefined);
      analysis = fallback.analysis;
      toolCalls = fallback.toolCalls;
    }

    const now = new Date().toISOString();
    const events = existing ? [...existing.events] : [];
    events.push(makeEvent("request_received", "Requester added a message (" + message.length + " characters)."));
    if (existing && existing.analysis.category !== analysis.category) {
      events.push(makeEvent("classification_changed", "Classification changed from " + existing.analysis.category + " to " + analysis.category + "."));
    }
    events.push(makeEvent("analysis_completed", "Analysis completed as " + analysis.category + "; status: " + analysis.status + "."));

    const record = {
      id: existing?.id ?? randomUUID(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      messages: [...conversation, { role: "assistant" as const, content: analysis.response }],
      analysis,
      events,
    };
    await saveCase(record);

    response.json({
      caseId: record.id,
      analysis,
      mode,
      providerWarning,
      storage: databaseConfigured() ? "postgres" : "local",
      events: record.events,
      toolCalls,
    });
  } catch (error) {
    console.error("Could not process case", error);
    response.status(500).json({ error: "Could not process this case." });
  }
});

export default router;
