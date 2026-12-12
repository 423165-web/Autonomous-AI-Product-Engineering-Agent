export type DemoLogLevel = "INFO" | "WARN" | "ERROR";

export type DemoLogEntry = {
  id: string;
  timestamp: string;
  level: DemoLogLevel;
  service: "collection-dashboard" | "dialer-service" | "whatsapp-notifier" | "ci-test-runner";
  event: string;
  message: string;
  metadata: Record<string, string | number | boolean>;
};

export const demoAppLogs: DemoLogEntry[] = [
  {
    id: "LOG-901",
    timestamp: "2026-12-12T01:10:02+05:30",
    level: "WARN",
    service: "collection-dashboard",
    event: "UTC_DATE_BUCKET_SHIFT",
    message: "Settled record COL-1004 (₹6,000) recorded at 01:10 IST mapped to UTC date 2026-12-11 during daily summary rollup.",
    metadata: { recordId: "COL-1004", amountInr: 6000, utcDate: "2026-12-11", istDate: "2026-12-12" },
  },
  {
    id: "LOG-902",
    timestamp: "2026-12-12T15:00:05+05:30",
    level: "INFO",
    service: "collection-dashboard",
    event: "REVERSED_RECORD_EXCLUDED",
    message: "Excluded reversed payment COL-1005 (₹9,000) from daily settled collection total.",
    metadata: { recordId: "COL-1005", status: "reversed", amountInr: 9000 },
  },
  {
    id: "LOG-903",
    timestamp: "2026-12-12T18:31:00+05:30",
    level: "INFO",
    service: "collection-dashboard",
    event: "DASHBOARD_SUMMARY_COMPUTED",
    message: "Computed dashboard summary for 2026-12-12 using UTC slice: ₹1,18,500 across 3 settled rows.",
    metadata: { displayedTotal: 118500, expectedIstTotal: 124500, discrepancyInr: 6000 },
  },
  {
    id: "LOG-904",
    timestamp: "2026-12-12T19:08:11+05:30",
    level: "WARN",
    service: "dialer-service",
    event: "CALL_BLOCKED_QUIET_HOURS",
    message: "Blocked outbound call CALL-402 at 19:08 local time under compliance rule QUIET_HOURS_19_00.",
    metadata: { callId: "CALL-402", ruleId: "QUIET_HOURS_19_00", localTime: "19:08", customerRegion: "IN-MH" },
  },
  {
    id: "LOG-905",
    timestamp: "2026-12-12T19:34:40+05:30",
    level: "WARN",
    service: "dialer-service",
    event: "CALL_BLOCKED_QUIET_HOURS",
    message: "Blocked outbound call CALL-403 at 19:34 local time under compliance rule QUIET_HOURS_19_00.",
    metadata: { callId: "CALL-403", ruleId: "QUIET_HOURS_19_00", localTime: "19:34", customerRegion: "IN-DL" },
  },
  {
    id: "LOG-906",
    timestamp: "2026-12-12T16:12:18+05:30",
    level: "ERROR",
    service: "whatsapp-notifier",
    event: "TEMPLATE_PARAM_MISMATCH",
    message: "WhatsApp dispatch rejected by provider: template payment_reminder_v3 requires 3 variables, received 2.",
    metadata: { template: "payment_reminder_v3", expectedVars: 3, actualVars: 2 },
  },
  {
    id: "LOG-907",
    timestamp: "2026-12-12T20:05:00+05:30",
    level: "ERROR",
    service: "ci-test-runner",
    event: "PATCH_VALIDATION_FAILED",
    message: "Sandbox test failed: removing status filter included reversed payment COL-1005 (₹9,000), producing ₹1,33,500 instead of ₹1,24,500.",
    metadata: { testName: "excludes reversed and pending collections", expected: 124500, actual: 133500 },
  },
];
