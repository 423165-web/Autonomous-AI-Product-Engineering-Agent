"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import type { CaseAnalysis, CaseEvent, CaseAnalysisResponse, Message, ToolCallSummary } from "@/lib/types";
type DatabaseStatus = { mode: "postgres" | "local"; configured: boolean; connected: boolean };
type ToolCatalog = {
  authorizedTools: Array<{ name: string; scope: string; target: string; description: string }>;
  blockedActions: Array<{ name: string; reason: string }>;
  liveSystemAccess: boolean;
};

const scenarios = [
  { label: "Incorrect dashboard numbers", text: "The collection dashboard is showing incorrect numbers." },
  { label: "Agent productivity idea", text: "We need AI to improve agent productivity." },
  { label: "Calls blocked after 7 PM", text: "The system is not allowing agents to call customers after 7 PM. Please fix this." },
  { label: "Conflicting requirements", text: "Two stakeholders gave conflicting requirements for the same feature." },
  { label: "Fix fails its tests", text: "The proposed bug fix was made, but the test cases fail." },
];

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:4000").replace(/\/+$/, "");

const initialMessage: Message = {
  role: "assistant",
  content: "Describe a business or product problem. I’ll ask for missing context, explain my classification, and suggest a safe next action.",
};

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([initialMessage]);
  const [analysis, setAnalysis] = useState<CaseAnalysis | null>(null);
  const [caseId, setCaseId] = useState<string | null>(null);
  const [events, setEvents] = useState<CaseEvent[]>([]);
  const [toolCalls, setToolCalls] = useState<ToolCallSummary[]>([]);
  const [mode, setMode] = useState<"ollama" | "sandbox">("sandbox");
  const [providerWarning, setProviderWarning] = useState<string | null>(null);
  const [databaseStatus, setDatabaseStatus] = useState<DatabaseStatus | null>(null);
  const [toolCatalog, setToolCatalog] = useState<ToolCatalog | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/api/db/status`)
      .then((response) => response.json())
      .then((status: DatabaseStatus) => { if (active) setDatabaseStatus(status); })
      .catch(() => { if (active) setDatabaseStatus({ mode: "local", configured: false, connected: false }); });
    fetch(`${API_BASE_URL}/api/tools`)
      .then((response) => response.json())
      .then((catalog: ToolCatalog) => { if (active) setToolCatalog(catalog); })
      .catch(() => { if (active) setToolCatalog(null); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem("resolve-ai-case");
    if (!saved) return;
    try {
      const state = JSON.parse(saved) as {
        caseId?: string | null;
        messages?: Message[];
        analysis?: CaseAnalysis | null;
        events?: CaseEvent[];
        toolCalls?: ToolCallSummary[];
        mode?: "ollama" | "openai" | "sandbox";
      };
      if (Array.isArray(state.messages) && state.messages.length) setMessages(state.messages);
      if (state.analysis) setAnalysis(state.analysis);
      if (state.caseId) setCaseId(state.caseId);
      if (Array.isArray(state.events)) setEvents(state.events);
      if (Array.isArray(state.toolCalls)) setToolCalls(state.toolCalls);
      if (state.mode) setMode(state.mode === "openai" ? "ollama" : state.mode);
    } catch {
      window.localStorage.removeItem("resolve-ai-case");
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem("resolve-ai-case", JSON.stringify({ caseId, messages, analysis, events, toolCalls, mode }));
  }, [caseId, messages, analysis, events, toolCalls, mode]);

  const confidence = useMemo(() => analysis ? `${Math.round(analysis.confidence * 100)}%` : "—", [analysis]);

  async function submit(text: string) {
    const clean = text.trim();
    if (!clean || busy) return;
    const previous = messages.slice(1);
    const nextMessages: Message[] = [...messages, { role: "user", content: clean }];
    setMessages(nextMessages);
    setInput("");
    setBusy(true);
    setProviderWarning(null);
    try {
      const response = await fetch(`${API_BASE_URL}/api/cases`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId, message: clean, history: previous }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Request failed.");
      const data = result as CaseAnalysisResponse & { providerWarning?: string | null };
      setCaseId(data.caseId);
      setAnalysis(data.analysis);
      setEvents(data.events);
      setToolCalls(data.toolCalls ?? []);
      setDatabaseStatus({ mode: data.storage, configured: data.storage === "postgres", connected: data.storage === "postgres" });
      setMode(data.mode);
      setProviderWarning(data.providerWarning ?? null);
      setMessages([...nextMessages, { role: "assistant", content: data.analysis.response }]);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Please try again.";
      setMessages([...nextMessages, { role: "assistant", content: `I couldn’t process that request: ${reason}` }]);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setMessages([initialMessage]);
    setAnalysis(null);
    setCaseId(null);
    setEvents([]);
    setToolCalls([]);
    setMode("sandbox");
    setProviderWarning(null);
    setInput("");
    window.localStorage.removeItem("resolve-ai-case");
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(input);
  }

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="#top"><span className="brand-mark">R</span><span>resolve<span className="brand-light">.ai</span></span></a>
        <div className="topbar-right"><span className="sandbox"><span className="live-dot" /> {mode === "ollama" ? "Ollama local model" : "Sandbox mode"}</span><span className="status">{databaseStatus?.connected ? "PostgreSQL connected" : databaseStatus?.mode === "local" ? "Local file fallback" : databaseStatus ? "Database unavailable" : "Checking database…"}</span><button className="reset-button" onClick={reset}>New case</button></div>
      </header>

      <section className="hero" id="top">
        <div className="eyebrow">PRODUCT + ENGINEERING INTAKE</div>
        <h1>From unclear request<br /><span>to clear next step.</span></h1>
        <p>Share a business problem. Resolve will gather context, explain its thinking, and prepare an outcome for human review.</p>
      </section>

      <section className="workspace" aria-label="AI case workspace">
        <div className="conversation panel">
          <div className="panel-heading"><div><span className="section-kicker">01 / INTAKE</span><h2>Talk through the issue</h2></div><span className="case-id">{caseId ? `CASE ${caseId.slice(0, 8).toUpperCase()}` : "NEW CASE"}</span></div>
          <div className="scenario-row"><span>Try a scenario</span>{scenarios.map((scenario) => <button key={scenario.label} onClick={() => void submit(scenario.text)} disabled={busy}>{scenario.label}</button>)}</div>
          <div className="chat" aria-live="polite">
            {messages.map((message, index) => <div className={`message ${message.role}`} key={`${index}-${message.content}`}><div className="avatar">{message.role === "assistant" ? "R" : "Y"}</div><div className="bubble"><span className="speaker">{message.role === "assistant" ? "RESOLVE" : "YOU"}</span><p>{message.content}</p></div></div>)}
            {busy && <div className="thinking"><span className="spinner" /> Reviewing the request…</div>}
          </div>
          <form className="composer" onSubmit={onSubmit}><textarea value={input} onChange={(event) => setInput(event.target.value)} placeholder="Describe the issue or answer a follow-up…" rows={2} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void submit(input); } }} /><div className="composer-footer"><span>Enter to send · Shift + Enter for a new line</span><button className="send-button" type="submit" disabled={busy || !input.trim()}>Send <span>↗</span></button></div></form>
        </div>

        <aside className="insights panel">
          <div className="panel-heading"><div><span className="section-kicker">02 / CASE BRIEF</span><h2>What we know</h2></div><span className={`status ${analysis?.status === "Escalated" ? "status-alert" : ""}`}>{analysis?.status ?? "Waiting"}</span></div>
          {providerWarning ? <div className="brief-section"><span className="field-label">PROVIDER NOTICE</span><p>{providerWarning}</p></div> : null}
          <div className="classification"><span className="field-label">CURRENT CLASSIFICATION</span><div className="classification-main"><span className="category-icon">✳</span><strong>{analysis?.category ?? "Not classified yet"}</strong></div><div className="confidence"><span>Confidence</span><strong>{confidence}</strong><div className="confidence-track"><i style={{ width: confidence }} /></div></div></div>
          {analysis?.decision ? <div className="brief-section"><span className="field-label">STRUCTURED DECISION</span><p><strong>{analysis.decision.outcome.replaceAll("_", " ")}</strong> — {analysis.decision.rationale}</p></div> : null}
          {toolCalls.length ? (
            <div className="brief-section">
              <span className="field-label">AUTHORIZED TOOLS CALLED · DEMO SANDBOX</span>
              <ul>
                {toolCalls.map((item, index) => (
                  <li key={item.name + index}>
                    <strong>{item.name}</strong>{" "}
                    <span className={`tool-badge ${item.authorized === false ? "tool-badge-denied" : ""}`}>
                      {item.authorized === false ? "DENIED" : (item.scope ?? "read_only")}
                      {item.target ? ` · ${item.target}` : ""}
                      {typeof item.durationMs === "number" ? ` · ${item.durationMs}ms` : ""}
                    </span>
                    : {item.summary}
                  </li>
                ))}
              </ul>
            </div>
          ) : toolCatalog ? (
            <div className="brief-section">
              <span className="field-label">AUTHORIZED TOOL POLICY · DEMO SANDBOX</span>
              <p>
                {toolCatalog.authorizedTools.length} read-only/sandbox tools enabled ({toolCatalog.authorizedTools.map((tool) => tool.name).join(", ")}).
                {" "}Production mutations ({toolCatalog.blockedActions.map((action) => action.name).join(", ")}) are blocked.
              </p>
            </div>
          ) : null}
          <div className="brief-section"><span className="field-label">NEXT ACTION</span><p>{analysis?.nextAction ?? "Submit a request to start gathering context."}</p></div>
          {analysis?.questions.length ? <div className="brief-section"><span className="field-label">OPEN QUESTIONS</span><ul>{analysis.questions.map((question) => <li key={question}>{question}</li>)}</ul></div> : null}
          {analysis?.evidence.length ? <div className="brief-section"><span className="field-label">EVIDENCE / NOTES</span><ul className="evidence-list">{analysis.evidence.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
          {analysis?.prd.length ? <div className="brief-section"><span className="field-label">DRAFT REQUIREMENT</span><ul>{analysis.prd.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
          {events.length ? <div className="brief-section"><span className="field-label">AUDIT HISTORY</span><ul>{events.slice(-5).map((item) => <li key={item.id}>{item.summary}</li>)}</ul></div> : null}
          <div className="human-note"><span className="shield">✓</span><p><strong>Human review required</strong><br />This demo cannot change production systems or create tickets.</p></div>
        </aside>
      </section>

      <footer className="footer"><span>AI PRODUCT & ENGINEERING AGENT</span><span>LOCAL CASE STORE · LOCAL OLLAMA · NO PRODUCTION INTEGRATIONS</span></footer>
    </main>
  );
}
