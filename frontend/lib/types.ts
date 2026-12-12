export type Category =
  | "Bug"
  | "Feature request"
  | "Enhancement"
  | "Configuration / operations"
  | "Possible duplicate"
  | "Needs more information";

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
  mode: "openai" | "sandbox";
  events: CaseEvent[];
};
