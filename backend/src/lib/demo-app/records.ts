export type CollectionStatus = "settled" | "pending_settlement" | "reversed";

export type CollectionRecord = {
  id: string;
  businessDateIst: string;
  branch: string;
  agentId: string;
  customerId: string;
  amountInr: number;
  status: CollectionStatus;
  recordedAtIst: string;
  recordedAtUtc: string;
};

export type CallAttemptRecord = {
  id: string;
  agentId: string;
  customerRegion: string;
  localTime: string;
  status: "completed" | "blocked_quiet_hours";
  ruleId: string | null;
  note: string;
};

export type CompliancePolicyRecord = {
  id: string;
  title: string;
  blockedAfterLocalTime: string;
  allowedWindow: string;
  regulation: string;
  owner: string;
  configurableByOps: boolean;
  summary: string;
};

export type HistoricalKnowledgeRecord = {
  id: string;
  kind: "resolved_bug" | "historical_prd" | "business_rule" | "known_issue";
  title: string;
  area: string;
  summary: string;
  resolutionOrDecision: string;
  tags: string[];
};

export const collectionRecords: CollectionRecord[] = [
  {
    id: "COL-1001",
    businessDateIst: "2026-12-12",
    branch: "Bengaluru-South",
    agentId: "AGT-14",
    customerId: "CUST-8821",
    amountInr: 45000,
    status: "settled",
    recordedAtIst: "2026-12-12T10:15:00+05:30",
    recordedAtUtc: "2026-12-12T04:45:00Z",
  },
  {
    id: "COL-1002",
    businessDateIst: "2026-12-12",
    branch: "Bengaluru-South",
    agentId: "AGT-19",
    customerId: "CUST-8840",
    amountInr: 38500,
    status: "settled",
    recordedAtIst: "2026-12-12T14:20:00+05:30",
    recordedAtUtc: "2026-12-12T08:50:00Z",
  },
  {
    id: "COL-1003",
    businessDateIst: "2026-12-12",
    branch: "Mumbai-West",
    agentId: "AGT-07",
    customerId: "CUST-8902",
    amountInr: 35000,
    status: "settled",
    recordedAtIst: "2026-12-12T17:45:00+05:30",
    recordedAtUtc: "2026-12-12T12:15:00Z",
  },
  {
    id: "COL-1004",
    businessDateIst: "2026-12-12",
    branch: "Mumbai-West",
    agentId: "AGT-07",
    customerId: "CUST-8911",
    amountInr: 6000,
    status: "settled",
    recordedAtIst: "2026-12-12T01:10:00+05:30",
    recordedAtUtc: "2026-12-11T19:40:00Z",
  },
  {
    id: "COL-1005",
    businessDateIst: "2026-12-12",
    branch: "Delhi-North",
    agentId: "AGT-22",
    customerId: "CUST-8955",
    amountInr: 9000,
    status: "reversed",
    recordedAtIst: "2026-12-12T15:00:00+05:30",
    recordedAtUtc: "2026-12-12T09:30:00Z",
  },
  {
    id: "COL-1006",
    businessDateIst: "2026-12-12",
    branch: "Delhi-North",
    agentId: "AGT-31",
    customerId: "CUST-8990",
    amountInr: 12000,
    status: "pending_settlement",
    recordedAtIst: "2026-12-12T18:30:00+05:30",
    recordedAtUtc: "2026-12-12T13:00:00Z",
  },
  {
    id: "COL-1007",
    businessDateIst: "2026-12-11",
    branch: "Bengaluru-South",
    agentId: "AGT-14",
    customerId: "CUST-8701",
    amountInr: 22000,
    status: "settled",
    recordedAtIst: "2026-12-11T16:00:00+05:30",
    recordedAtUtc: "2026-12-11T10:30:00Z",
  },
];

export const callAttemptRecords: CallAttemptRecord[] = [
  {
    id: "CALL-401",
    agentId: "AGT-14",
    customerRegion: "IN-KA",
    localTime: "18:42",
    status: "completed",
    ruleId: null,
    note: "Call connected within permitted 08:00–19:00 local window.",
  },
  {
    id: "CALL-402",
    agentId: "AGT-19",
    customerRegion: "IN-MH",
    localTime: "19:08",
    status: "blocked_quiet_hours",
    ruleId: "QUIET_HOURS_19_00",
    note: "Outbound call blocked automatically after 19:00 customer local time.",
  },
  {
    id: "CALL-403",
    agentId: "AGT-22",
    customerRegion: "IN-DL",
    localTime: "19:34",
    status: "blocked_quiet_hours",
    ruleId: "QUIET_HOURS_19_00",
    note: "Outbound call blocked automatically after 19:00 customer local time.",
  },
];

export const compliancePolicies: CompliancePolicyRecord[] = [
  {
    id: "QUIET_HOURS_19_00",
    title: "Outbound Customer Calling Quiet Hours",
    blockedAfterLocalTime: "19:00",
    allowedWindow: "08:00-19:00 customer local time",
    regulation: "Lending & collection quiet-hours compliance policy",
    owner: "Compliance & Legal",
    configurableByOps: false,
    summary: "All outbound collection calls are blocked between 19:00 and 08:00 in the customer's local timezone.",
  },
];

export const historicalKnowledgeRecords: HistoricalKnowledgeRecord[] = [
  {
    id: "HIST-101",
    kind: "resolved_bug",
    title: "Collection daily rollup missed early-morning IST settlements",
    area: "collection-dashboard",
    summary: "Daily aggregation grouped timestamps by UTC date instead of Asia/Kolkata business date.",
    resolutionOrDecision: "Group settled collections by businessDateIst while preserving exclusion of reversed and pending_settlement rows.",
    tags: ["collection", "dashboard", "timezone", "utc", "ist"],
  },
  {
    id: "HIST-102",
    kind: "business_rule",
    title: "7 PM outbound calling cutoff is a mandatory compliance guard",
    area: "dialer-policy",
    summary: "Ops teams occasionally report 7 PM call blocks as dialer bugs; the guard is intentional.",
    resolutionOrDecision: "Do not remove QUIET_HOURS_19_00. Verify customer timezone mapping or escalate policy exceptions to Compliance.",
    tags: ["dialer", "7 pm", "quiet hours", "compliance", "calling"],
  },
  {
    id: "HIST-103",
    kind: "historical_prd",
    title: "Agent Productivity Discovery Pilot",
    area: "agent-workspace",
    summary: "Prior discovery showed post-call disposition entry and context lookup consumed 38% of handle time.",
    resolutionOrDecision: "Baseline handle time and QA accuracy must be defined before selecting AI vs workflow automation.",
    tags: ["productivity", "ai", "agent", "prd", "baseline"],
  },
  {
    id: "HIST-104",
    kind: "known_issue",
    title: "WhatsApp template variable mismatch drops delivery receipts",
    area: "whatsapp-notifier",
    summary: "Template v3 expects 3 parameters; legacy campaign payloads send 2.",
    resolutionOrDecision: "Validate template schema before enqueueing notification jobs.",
    tags: ["whatsapp", "messages", "notifications", "template"],
  },
];
