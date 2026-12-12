import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { runSandboxWorkflow } from "@/lib/workflow";
import { analyzeWithOllama } from "@/lib/ai/provider";
import { getCase, listCases, saveCase } from "@/lib/case-store";
import { databaseConfigured } from "@/lib/db/pool";
import type { CaseEvent, Message, ToolCallSummary } from "@/lib/types";

export const runtime = "nodejs";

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

function event(type: CaseEvent["type"], summary: string): CaseEvent {
  return { id: randomUUID(), at: new Date().toISOString(), type, summary };
}

export async function GET() {
  try {
    const records = await listCases();
    const storage = databaseConfigured() ? "postgres" : "local";
    return NextResponse.json({
      storage,
      cases: records.map(({ id, createdAt, updatedAt, analysis, events }) => ({
        id,
        createdAt,
        updatedAt,
        category: analysis.category,
        status: analysis.status,
        events,
      })),
    });
  } catch (error) {
    console.error("Could not list cases", error);
    return NextResponse.json({ error: "Could not load saved cases." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    if (!isObject(body) || typeof body.message !== "string" || !body.message.trim()) {
      return NextResponse.json({ error: "Enter a non-empty message." }, { status: 400 });
    }

    const message = body.message.trim();
    if (message.length > 5000) {
      return NextResponse.json({ error: "Please keep each message under 5,000 characters." }, { status: 413 });
    }

    const caseId = typeof body.caseId === "string" ? body.caseId : null;
    if (caseId && !/^[0-9a-f-]{36}$/i.test(caseId)) {
      return NextResponse.json({ error: "Invalid case ID." }, { status: 400 });
    }

    const existing = caseId ? await getCase(caseId) : null;
    if (caseId && !existing) return NextResponse.json({ error: "Saved case not found." }, { status: 404 });

    const priorMessages = existing?.messages ?? cleanHistory(body.history);
    const conversation: Message[] = [...priorMessages, { role: "user", content: message }];
    let mode: "ollama" | "sandbox" = "ollama";
    let providerWarning: string | null = null;
    let analysis;
    let toolCalls: ToolCallSummary[] = [];

    try {
      const modelResult = await analyzeWithOllama(conversation, caseId ?? undefined);
      if (modelResult) {
        analysis = modelResult.analysis;
        toolCalls = modelResult.toolCalls;
      } else {
        mode = "sandbox";
        const sandboxResult = runSandboxWorkflow(message, priorMessages, caseId ?? undefined);
        analysis = sandboxResult.analysis;
        toolCalls = sandboxResult.toolCalls;
      }
    } catch (error) {
      console.error("Model analysis failed; using sandbox workflow", error);
      mode = "sandbox";
      providerWarning = "Local Ollama could not be reached, so this response uses the sandbox workflow.";
      const sandboxResult = runSandboxWorkflow(message, priorMessages, caseId ?? undefined);
      analysis = sandboxResult.analysis;
      toolCalls = sandboxResult.toolCalls;
    }

    const now = new Date().toISOString();
    const caseEvents = existing ? [...existing.events] : [];
    caseEvents.push(event("request_received", `Requester added a message (${message.length} characters).`));
    if (existing && existing.analysis.category !== analysis.category) {
      caseEvents.push(event("classification_changed", `Classification changed from ${existing.analysis.category} to ${analysis.category}.`));
    }
    caseEvents.push(event("analysis_completed", `Analysis completed as ${analysis.category}; status: ${analysis.status}.`));

    const record = {
      id: existing?.id ?? randomUUID(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      messages: [...conversation, { role: "assistant" as const, content: analysis.response }],
      analysis,
      events: caseEvents,
    };
    await saveCase(record);

    return NextResponse.json({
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
    return NextResponse.json({ error: "Could not process this case." }, { status: 500 });
  }
}
