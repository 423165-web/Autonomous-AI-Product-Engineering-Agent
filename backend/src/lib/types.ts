export type Category =
  | "Bug"
  | "Feature request"
  | "Enhancement"
  | "Configuration / operations"
  | "Possible duplicate"
  | "Needs more information";

export type CaseDecision = {
  outcome: "ask_for_context" | "ready_for_human_review" | "escalate";
  rationale: string;
};

export type ToolScope = "read_only" | "sandbox_verify" | "denied";

export type ToolActorRole = "ai_agent" | "requester" | "product_manager" | "engineer";

export type ToolCallSummary = {
  name: string;
  summary: string;
  authorized?: boolean;
  scope?: ToolScope;
  target?: string;
  durationMs?: number;
};

export type Message = {
  role: "user" | "assistant";
  content: string;
};

export type CaseAnalysis = {
  category: Category;
  confidence: number;
  response: string;
  questions: string[];
  nextAction: string;
  evidence: string[];
  prd: string[];
  status: "Gathering context" | "Ready for review" | "Escalated";
  decision: CaseDecision;
};

export type CaseEvent = {
  id: string;
  at: string;
  type: "request_received" | "analysis_completed" | "classification_changed";
  summary: string;
};

export type CaseRecord = {
  id: string;
  createdAt: string;
  updatedAt: string;
  messages: Message[];
  analysis: CaseAnalysis;
  events: CaseEvent[];
};

export type CaseAnalysisResponse = {
  caseId: string;
  analysis: CaseAnalysis;
  mode: "ollama" | "sandbox";
  providerWarning: string | null;
  storage: "postgres" | "local";
  events: CaseEvent[];
  toolCalls: ToolCallSummary[];
};
