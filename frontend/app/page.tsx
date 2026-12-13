"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import type { AuthenticatedUser, CaseAnalysis, CaseEvent, CaseAnalysisResponse, CaseRecord, Message, ToolCallSummary } from "@/lib/types";
type DatabaseStatus = { mode: "postgres" | "local"; configured: boolean; connected: boolean };
type SavedCase = {
  id: string;
  createdAt: string;
  updatedAt: string;
  category: string;
  status: string;
  productRequirementReview: "pending" | "approved" | "changes_requested" | null;
  draftPrStatus: "pending_human_review" | "approved_for_merge" | "changes_requested" | null;
};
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
  const [reviewBusy, setReviewBusy] = useState(false);
  const [githubBusy, setGithubBusy] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthenticatedUser | null>(null);
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);
  const [savedCases, setSavedCases] = useState<SavedCase[]>([]);
  const [caseRefresh, setCaseRefresh] = useState(0);
  const [reviewNote, setReviewNote] = useState("");
  const authUserId = authUser?.id;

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
    let active = true;
    const savedToken = window.sessionStorage.getItem("resolve-ai-session");
    if (!savedToken) {
      window.queueMicrotask(() => { if (active) setAuthReady(true); });
      return () => { active = false; };
    }

    fetch(API_BASE_URL + "/api/auth/me", {
      headers: { Authorization: "Bearer " + savedToken },
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Session expired.");
        if (active) {
          setAuthToken(savedToken);
          setAuthUser(result.user as AuthenticatedUser);
        }
      })
      .catch(() => {
        window.sessionStorage.removeItem("resolve-ai-session");
      })
      .finally(() => { if (active) setAuthReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!authToken) return;
    let active = true;
    fetch(API_BASE_URL + "/api/cases", {
      headers: { Authorization: "Bearer " + authToken },
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not load review queue.");
        if (active) setSavedCases((result.cases ?? []) as SavedCase[]);
      })
      .catch((error) => {
        if (active) setProviderWarning(error instanceof Error ? error.message : "Could not load review queue.");
      });
    return () => { active = false; };
  }, [authToken, caseRefresh]);

  useEffect(() => {
    if (!authUserId) return;
    let active = true;
    const storageKey = "resolve-ai-case:" + authUserId;
    const saved = window.localStorage.getItem(storageKey);
    if (saved) {
      try {
        const state = JSON.parse(saved) as {
          caseId?: string | null;
          messages?: Message[];
          analysis?: CaseAnalysis | null;
          events?: CaseEvent[];
          toolCalls?: ToolCallSummary[];
          mode?: "ollama" | "openai" | "sandbox";
        };
        window.queueMicrotask(() => {
          if (!active) return;
          if (Array.isArray(state.messages) && state.messages.length) setMessages(state.messages);
          if (state.analysis) setAnalysis(state.analysis);
          if (state.caseId) setCaseId(state.caseId);
          if (Array.isArray(state.events)) setEvents(state.events);
          if (Array.isArray(state.toolCalls)) setToolCalls(state.toolCalls);
          if (state.mode) setMode(state.mode === "openai" ? "ollama" : state.mode);
        });
      } catch {
        window.localStorage.removeItem(storageKey);
      }
    }
    return () => { active = false; };
  }, [authUserId]);

  useEffect(() => {
    if (!authUserId) return;
    window.localStorage.setItem("resolve-ai-case:" + authUserId, JSON.stringify({ caseId, messages, analysis, events, toolCalls, mode }));
  }, [authUserId, caseId, messages, analysis, events, toolCalls, mode]);

  const confidence = useMemo(() => analysis ? `${Math.round(analysis.confidence * 100)}%` : "—", [analysis]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loginBusy) return;
    setLoginBusy(true);
    setLoginError(null);
    try {
      const response = await fetch(API_BASE_URL + "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: loginUsername, password: loginPassword }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Sign-in failed.");
      window.sessionStorage.setItem("resolve-ai-session", result.accessToken as string);
      setAuthToken(result.accessToken as string);
      setAuthUser(result.user as AuthenticatedUser);
      setLoginPassword("");
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "Sign-in failed.");
    } finally {
      setLoginBusy(false);
    }
  }

  async function signOut() {
    if (authToken) {
      void fetch(API_BASE_URL + "/api/auth/logout", {
        method: "POST",
        headers: { Authorization: "Bearer " + authToken },
      });
    }
    window.sessionStorage.removeItem("resolve-ai-session");
    reset();
    setAuthToken(null);
    setAuthUser(null);
    setSavedCases([]);
    setAuthReady(true);
  }

  async function openSavedCase(id: string) {
    if (!authToken) return;
    try {
      const response = await fetch(API_BASE_URL + "/api/cases/" + encodeURIComponent(id), {
        headers: { Authorization: "Bearer " + authToken },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not open case.");
      const record = result as CaseRecord;
      setCaseId(record.id);
      setAnalysis(record.analysis);
      setEvents(record.events);
      setMessages([initialMessage, ...record.messages]);
      setToolCalls([]);
      setMode("sandbox");
      setProviderWarning(null);
    } catch (error) {
      setProviderWarning(error instanceof Error ? error.message : "Could not open case.");
    }
  }

  async function reviewCase(kind: "product_requirement" | "draft_pr", decision: "approve" | "request_changes") {
    if (!caseId || !authToken || reviewBusy) return;
    setReviewBusy(true);
    try {
      const response = await fetch(API_BASE_URL + "/api/cases/" + encodeURIComponent(caseId) + "/review", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + authToken },
        body: JSON.stringify({ kind, decision, note: reviewNote }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Review request failed.");
      setAnalysis(result.analysis as CaseAnalysis);
      setEvents((result.events ?? []) as CaseEvent[]);
      setReviewNote("");
      setCaseRefresh((value) => value + 1);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Could not submit review.";
      setProviderWarning(reason);
    } finally {
      setReviewBusy(false);
    }
  }

  async function createGitHubReviewTicket() {
    if (!caseId || !authToken || authUser?.role !== "engineer" || githubBusy) return;
    setGithubBusy(true);
    setProviderWarning(null);
    try {
      const response = await fetch(`${API_BASE_URL}/api/cases/${encodeURIComponent(caseId)}/github-review-ticket`, {
        method: "POST",
        headers: { Authorization: "Bearer " + authToken },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not create the GitHub review ticket.");
      setAnalysis(result.analysis as CaseAnalysis);
      setEvents((result.events ?? []) as CaseEvent[]);
      setCaseRefresh((value) => value + 1);
    } catch (error) {
      setProviderWarning(error instanceof Error ? error.message : "Could not create the GitHub review ticket.");
    } finally {
      setGithubBusy(false);
    }
  }

  async function submit(text: string) {
    const clean = text.trim();
    if (!clean || busy || !authToken || authUser?.role !== "requester") return;
    const previous = messages.slice(1);
    const nextMessages: Message[] = [...messages, { role: "user", content: clean }];
    setMessages(nextMessages);
    setInput("");
    setBusy(true);
    setProviderWarning(null);
    try {
      const response = await fetch(`${API_BASE_URL}/api/cases`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + authToken },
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
      setCaseRefresh((value) => value + 1);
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
    if (authUser) window.localStorage.removeItem("resolve-ai-case:" + authUser.id);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(input);
  }

  if (!authReady) {
    return <main className="shell"><section className="auth-panel panel"><p>Checking your session…</p></section></main>;
  }

  if (!authUser) {
    return (
      <main className="shell">
        <header className="topbar">
          <a className="brand" href="#"><span className="brand-mark">R</span><span>resolve<span className="brand-light">.ai</span></span></a>
        </header>
        <section className="auth-panel panel">
          <span className="section-kicker">SECURE WORKSPACE</span>
          <h1>Sign in to Resolve</h1>
          <p>Use the requester, product manager, or engineer account configured by the project owner.</p>
          <form className="auth-form" onSubmit={signIn}>
            <label htmlFor="login-username">Username</label>
            <input id="login-username" autoComplete="username" value={loginUsername} onChange={(event) => setLoginUsername(event.target.value)} required />
            <label htmlFor="login-password">Password</label>
            <input id="login-password" type="password" autoComplete="current-password" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} required />
            {loginError ? <p className="auth-error" role="alert">{loginError}</p> : null}
            <button className="send-button" type="submit" disabled={loginBusy}>{loginBusy ? "Signing in…" : "Sign in"}</button>
          </form>
          <p className="auth-hint">Local demo account setup is documented in backend/README.md. Passwords are kept in backend/.env.local.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="#top"><span className="brand-mark">R</span><span>resolve<span className="brand-light">.ai</span></span></a>
        <div className="topbar-right"><span className="sandbox"><span className="live-dot" /> {mode === "ollama" ? "Ollama local model" : "Sandbox mode"}</span><span className="status">{databaseStatus?.connected ? "PostgreSQL connected" : databaseStatus?.mode === "local" ? "Local file fallback" : databaseStatus ? "Database unavailable" : "Checking database…"}</span><span className="role-pill">{authUser.username} · {authUser.role.replaceAll("_", " ")}</span>{authUser.role === "requester" ? <button className="reset-button" onClick={reset}>New case</button> : null}<button className="reset-button" onClick={() => void signOut()}>Sign out</button></div>
      </header>

      <section className="hero" id="top">
        <div className="eyebrow">PRODUCT + ENGINEERING INTAKE</div>
        <h1>From unclear request<br /><span>to clear next step.</span></h1>
        <p>Share a business problem. Resolve will gather context, explain its thinking, and prepare an outcome for human review.</p>
      </section>

      <section className="workspace" aria-label="AI case workspace">
        <div className="conversation panel">
          <div className="panel-heading"><div><span className="section-kicker">01 / INTAKE</span><h2>Talk through the issue</h2></div><span className="case-id">{caseId ? `CASE ${caseId.slice(0, 8).toUpperCase()}` : "NEW CASE"}</span></div>
          <div className="scenario-row"><span>Try a scenario</span>{scenarios.map((scenario) => <button key={scenario.label} onClick={() => void submit(scenario.text)} disabled={busy || authUser.role !== "requester"}>{scenario.label}</button>)}</div>
          <div className="chat" aria-live="polite">
            {messages.map((message, index) => <div className={`message ${message.role}`} key={`${index}-${message.content}`}><div className="avatar">{message.role === "assistant" ? "R" : "Y"}</div><div className="bubble"><span className="speaker">{message.role === "assistant" ? "RESOLVE" : "YOU"}</span><p>{message.content}</p></div></div>)}
            {busy && <div className="thinking"><span className="spinner" /> Reviewing the request…</div>}
          </div>
          <form className="composer" onSubmit={onSubmit}><textarea value={input} onChange={(event) => setInput(event.target.value)} placeholder={authUser.role === "requester" ? "Describe the issue or answer a follow-up…" : "Reviewer accounts use the review controls on the right."} rows={2} disabled={authUser.role !== "requester"} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void submit(input); } }} /><div className="composer-footer"><span>{authUser.role === "requester" ? "Enter to send · Shift + Enter for a new line" : "Only requesters can add intake messages"}</span><button className="send-button" type="submit" disabled={busy || authUser.role !== "requester" || !input.trim()}>Send <span>↗</span></button></div></form>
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
          {analysis?.productDiscovery ? (
            <div className="brief-section discovery-section">
              <span className="field-label">PRODUCT DISCOVERY · {Object.values(analysis.productDiscovery).filter((field) => field.status === "answered").length}/8 CAPTURED</span>
              <ul className="discovery-list">
                {([
                  ["Affected users", analysis.productDiscovery.affectedUsers],
                  ["Workflow", analysis.productDiscovery.workflow],
                  ["Baseline", analysis.productDiscovery.baseline],
                  ["Success metrics", analysis.productDiscovery.successMetrics],
                  ["Alternatives", analysis.productDiscovery.alternatives],
                  ["Dependencies", analysis.productDiscovery.dependencies],
                  ["Edge cases", analysis.productDiscovery.edgeCases],
                  ["Acceptance criteria", analysis.productDiscovery.acceptanceCriteria],
                ] as const).map(([label, field]) => (
                  <li className="discovery-item" key={label}>
                    <div><strong>{label}</strong><span className={`discovery-status ${field.status}`}>{field.status === "answered" ? "CAPTURED" : "OPEN"}</span></div>
                    <p>{field.details.length ? field.details.join(" ") : "Not provided yet."}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {analysis?.questions.length ? <div className="brief-section"><span className="field-label">OPEN QUESTIONS</span><ul>{analysis.questions.map((question) => <li key={question}>{question}</li>)}</ul></div> : null}
          {analysis?.evidence.length ? <div className="brief-section"><span className="field-label">EVIDENCE / NOTES</span><ul className="evidence-list">{analysis.evidence.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
          {analysis?.draftPr ? (
            <div className="brief-section pr-card">
              <div className="pr-header">
                <span className="field-label">DRAFT PULL REQUEST · ISOLATED SANDBOX</span>
                <span className={`tool-badge ${analysis.draftPr.status === "changes_requested" ? "tool-badge-denied" : ""}`}>
                  {analysis.draftPr.status === "approved_for_merge"
                    ? "ENGINEER APPROVED"
                    : analysis.draftPr.status === "changes_requested"
                      ? "CHANGES REQUESTED"
                      : "PENDING HUMAN REVIEW"}
                </span>
              </div>
              <p>
                <strong>{analysis.draftPr.id}</strong> — {analysis.draftPr.title}
              </p>
              <p className="pr-meta">
                Branch: <code>{analysis.draftPr.branch}</code> → <code>{analysis.draftPr.baseBranch}</code> · Target: <code>{analysis.draftPr.targetFile}</code>
              </p>
              <p className="pr-meta">
                Tests: {analysis.draftPr.tests.passedTests}/{analysis.draftPr.tests.totalTests} passed ({analysis.draftPr.tests.runner}) · Production modified: <strong>No</strong>
              </p>
              <pre className="pr-diff">{analysis.draftPr.diff}</pre>
              {analysis.draftPr.reviewedBy ? (
                <p className="pr-meta">Reviewed by {analysis.draftPr.reviewedBy}</p>
              ) : null}
              {analysis.draftPr.githubReviewTicket ? (
                <p className="pr-meta">GitHub review ticket: <a href={analysis.draftPr.githubReviewTicket.url} target="_blank" rel="noreferrer">#{analysis.draftPr.githubReviewTicket.number} · {analysis.draftPr.githubReviewTicket.repository}</a></p>
              ) : authUser.role === "engineer" && analysis.draftPr.status === "approved_for_merge" ? (
                <div className="github-ticket-action">
                  <p className="pr-meta">Creates an issue in the configured private test repository with the approved summary and sandbox test results. No code is pushed.</p>
                  <button type="button" className="pr-approve" disabled={githubBusy} onClick={() => void createGitHubReviewTicket()}>{githubBusy ? "Creating GitHub issue…" : "Create GitHub review issue"}</button>
                </div>
              ) : null}
              {authUser.role === "engineer" && analysis.draftPr.status === "pending_human_review" ? (
                <>
                  <label className="review-note-label" htmlFor="draft-review-note">Review note (required to request changes)</label>
                  <textarea id="draft-review-note" className="review-note" value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} maxLength={500} />
                  <div className="pr-actions">
                    <button type="button" className="pr-approve" disabled={reviewBusy} onClick={() => void reviewCase("draft_pr", "approve")}>Approve Draft PR</button>
                    <button type="button" className="pr-reject" disabled={reviewBusy || reviewNote.trim().length < 5} onClick={() => void reviewCase("draft_pr", "request_changes")}>Request Changes</button>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
          {analysis?.prd.length ? (
            <div className="brief-section">
              <span className="field-label">DRAFT REQUIREMENT</span>
              <ul>{analysis.prd.map((item) => <li key={item}>{item}</li>)}</ul>
              {analysis.productRequirementReview ? (
                <p className="pr-meta">
                  Product review: <strong>{analysis.productRequirementReview.status.replaceAll("_", " ")}</strong>
                  {analysis.productRequirementReview.reviewerName ? " · " + analysis.productRequirementReview.reviewerName : ""}
                  {analysis.productRequirementReview.note ? " · " + analysis.productRequirementReview.note : ""}
                </p>
              ) : null}
              {authUser.role === "product_manager" && (analysis.productRequirementReview?.status ?? "pending") === "pending" ? (
                <>
                  <label className="review-note-label" htmlFor="prd-review-note">Review note (required to request changes)</label>
                  <textarea id="prd-review-note" className="review-note" value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} maxLength={500} />
                  {(!analysis.productDiscovery || Object.values(analysis.productDiscovery).some((field) => field.status === "open")) ? <p className="discovery-approval-hint">Complete all eight discovery areas before approval.</p> : null}
                  <div className="pr-actions">
                    <button type="button" className="pr-approve" disabled={reviewBusy || !analysis.productDiscovery || Object.values(analysis.productDiscovery).some((field) => field.status === "open")} onClick={() => void reviewCase("product_requirement", "approve")}>Approve Requirement</button>
                    <button type="button" className="pr-reject" disabled={reviewBusy || reviewNote.trim().length < 5} onClick={() => void reviewCase("product_requirement", "request_changes")}>Request Changes</button>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
          {savedCases.length ? (
            <div className="brief-section case-queue">
              <span className="field-label">{authUser.role === "requester" ? "YOUR CASES" : authUser.role === "product_manager" ? "PRODUCT REVIEW QUEUE" : "ENGINEERING REVIEW QUEUE"}</span>
              <ul>
                {savedCases.map((item) => (
                  <li key={item.id}>
                    <button type="button" className="case-queue-item" onClick={() => void openSavedCase(item.id)}>
                      <strong>{item.category}</strong>
                      <span>{authUser.role === "product_manager" ? "Requirement: " + (item.productRequirementReview ?? "—") : authUser.role === "engineer" ? "Draft PR: " + (item.draftPrStatus ?? "—") : item.status}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {events.length ? <div className="brief-section"><span className="field-label">AUDIT HISTORY</span><ul>{events.slice(-8).map((item) => <li key={item.id}>{item.summary}{item.actorRole ? " · " + item.actorRole.replaceAll("_", " ") : ""}</li>)}</ul></div> : null}
          <div className="human-note"><span className="shield">✓</span><p><strong>Human review required</strong><br />This demo cannot change production systems or create tickets.</p></div>
        </aside>
      </section>

      <footer className="footer"><span>AI PRODUCT & ENGINEERING AGENT</span><span>LOCAL CASE STORE · LOCAL OLLAMA · NO PRODUCTION INTEGRATIONS</span></footer>
    </main>
  );
}
