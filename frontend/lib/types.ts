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
