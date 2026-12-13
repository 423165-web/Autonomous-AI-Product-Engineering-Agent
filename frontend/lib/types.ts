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

export type ToolScope = "read_only" | "sandbox_write" | "sandbox_verify" | "draft_pr" | "denied";

export type ToolActorRole = "ai_agent" | "requester" | "product_manager" | "engineer";

export type ToolCallSummary = {
  name: string;
  summary: string;
  authorized?: boolean;
  scope?: ToolScope;
  target?: string;
  durationMs?: number;
};

export type GitHubReviewTicket = {
  number: number;
  url: string;
  repository: string;
  createdAt: string;
};

export type DraftPullRequest = {
  id: string;
  title: string;
  branch: string;
  baseBranch: string;
  targetFile: string;
  sandboxPath: string;
  status: "pending_human_review" | "approved_for_merge" | "changes_requested";
  productionModified: false;
  rootCause: string;
  summary: string;
  diff: string;
  tests: {
    runner: string;
    baselinePassed: boolean;
    baselineSummary: string;
    patchedPassed: boolean;
    patchedSummary: string;
    totalTests: number;
    passedTests: number;
    failedTests: number;
  };
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
  githubReviewTicket?: GitHubReviewTicket;
};

export type Message = {
  role: "user" | "assistant";
  content: string;
};

export type DiscoveryField = { status: "open" | "answered"; details: string[] };

export type ProductDiscovery = {
  affectedUsers: DiscoveryField;
  workflow: DiscoveryField;
  baseline: DiscoveryField;
  successMetrics: DiscoveryField;
  alternatives: DiscoveryField;
  dependencies: DiscoveryField;
  edgeCases: DiscoveryField;
  acceptanceCriteria: DiscoveryField;
};

export type HumanRole = "requester" | "product_manager" | "engineer";

export type HumanReviewRecord = {
  status: "pending" | "approved" | "changes_requested";
  reviewerId?: string;
  reviewerName?: string;
  reviewerRole?: "product_manager" | "engineer";
  reviewedAt?: string;
  note?: string;
};

export type AuthenticatedUser = {
  id: string;
  username: string;
  role: HumanRole;
  expiresAt: number;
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
  productDiscovery?: ProductDiscovery;
  productRequirementReview?: HumanReviewRecord;
  draftPr?: DraftPullRequest;
};

export type CaseEvent = {
  id: string;
  at: string;
  type: "request_received" | "analysis_completed" | "classification_changed" | "human_review_decision";
  summary: string;
  actorId?: string;
  actorRole?: HumanRole;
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
