import { callAttemptRecords, collectionRecords, compliancePolicies } from "@/lib/demo-app/records";

export type DemoModuleId = "collection-dashboard" | "dialer-policy" | "whatsapp-notifier";
export type DemoCheckTarget = "collection-dashboard-repro" | "dialer-quiet-hours-check" | "proposed-fix-validation";

export type DemoModuleInfo = {
  id: DemoModuleId;
  filePath: string;
  owner: string;
  summary: string;
  invariants: string[];
  excerpt: string;
};

export const demoModules: Record<DemoModuleId, DemoModuleInfo> = {
  "collection-dashboard": {
    id: "collection-dashboard",
    filePath: "demo-app/services/collection-dashboard.ts",
    owner: "Payments & Reporting Team",
    summary: "Aggregates daily settled collections for the operations dashboard.",
    invariants: [
      "Only include records with status === 'settled'.",
      "Exclude 'reversed' and 'pending_settlement' records.",
      "Aggregate by IST business date (Asia/Kolkata), not UTC slice.",
    ],
    excerpt: [
      "export function computeDailyCollectionTotal(records, targetDate) {",
      "  // BUG: slices UTC timestamp instead of businessDateIst",
      "  return records",
      "    .filter((r) => r.status === 'settled' && r.recordedAtUtc.slice(0, 10) === targetDate)",
      "    .reduce((sum, r) => sum + r.amountInr, 0);",
      "}",
    ].join("\n"),
  },
  "dialer-policy": {
    id: "dialer-policy",
    filePath: "demo-app/services/dialer-policy.ts",
    owner: "Compliance & Dialer Platform",
    summary: "Enforces customer quiet-hours rules before placing outbound calls.",
    invariants: [
      "Block outbound calls when customer local time >= 19:00 or < 08:00.",
      "Compliance policy QUIET_HOURS_19_00 cannot be disabled by engineering without Compliance sign-off.",
    ],
    excerpt: [
      "export function canPlaceOutboundCall(localTime) {",
      "  const [hh] = localTime.split(':').map(Number);",
      "  if (hh >= 19 || hh < 8) {",
      "    return { allowed: false, ruleId: 'QUIET_HOURS_19_00' };",
      "  }",
      "  return { allowed: true, ruleId: null };",
      "}",
    ].join("\n"),
  },
  "whatsapp-notifier": {
    id: "whatsapp-notifier",
    filePath: "demo-app/services/whatsapp-notifier.ts",
    owner: "Customer Messaging Team",
    summary: "Dispatches payment reminder templates to WhatsApp provider.",
    invariants: [
      "Payload variables must match registered template parameter count before sending.",
    ],
    excerpt: [
      "export function validateTemplatePayload(template, vars) {",
      "  if (template === 'payment_reminder_v3' && vars.length !== 3) {",
      "    throw new Error('TEMPLATE_PARAM_MISMATCH');",
      "  }",
      "}",
    ].join("\n"),
  },
};

export function computeCollectionDashboardSnapshot(targetDate = "2026-12-12") {
  const buggyUtcRows = collectionRecords.filter(
    (record) => record.status === "settled" && record.recordedAtUtc.slice(0, 10) === targetDate,
  );
  const expectedIstRows = collectionRecords.filter(
    (record) => record.status === "settled" && record.businessDateIst === targetDate,
  );
  const displayedTotal = buggyUtcRows.reduce((sum, row) => sum + row.amountInr, 0);
  const expectedTotal = expectedIstRows.reduce((sum, row) => sum + row.amountInr, 0);
  const missingRecordIds = expectedIstRows
    .filter((row) => !buggyUtcRows.some((shown) => shown.id === row.id))
    .map((row) => row.id);

  return {
    targetDate,
    currency: "INR",
    displayedTotal,
    expectedTotal,
    difference: expectedTotal - displayedTotal,
    displayedRecordCount: buggyUtcRows.length,
    expectedRecordCount: expectedIstRows.length,
    missingRecordIds,
  };
}

export function evaluateDialerPolicy(localTime = "19:08") {
  const policy = compliancePolicies[0];
  const [hourText = "19"] = localTime.split(":");
  const hour = Number(hourText);
  const allowed = Number.isFinite(hour) ? hour >= 8 && hour < 19 : false;
  const blockedCallsObserved = callAttemptRecords.filter((call) => call.status === "blocked_quiet_hours").length;

  return {
    policyId: policy.id,
    title: policy.title,
    blockedAfterLocalTime: policy.blockedAfterLocalTime,
    allowedWindow: policy.allowedWindow,
    configurableByOps: policy.configurableByOps,
    sampleCheckTime: localTime,
    allowed,
    blockedCallsObserved,
  };
}

export function runDemoCheck(target: DemoCheckTarget) {
  if (target === "collection-dashboard-repro") {
    const snapshot = computeCollectionDashboardSnapshot("2026-12-12");
    return {
      target,
      passed: snapshot.difference === 0,
      reproduced: snapshot.difference !== 0,
      details: snapshot,
      summary: `Reproduced collection mismatch on 2026-12-12: displayed ₹${snapshot.displayedTotal.toLocaleString("en-IN")} vs expected ₹${snapshot.expectedTotal.toLocaleString("en-IN")} (missing ${snapshot.missingRecordIds.join(", ")}).`,
    };
  }

  if (target === "dialer-quiet-hours-check") {
    const dayCheck = evaluateDialerPolicy("18:42");
    const nightCheck = evaluateDialerPolicy("19:08");
    const passed = dayCheck.allowed === true && nightCheck.allowed === false;
    return {
      target,
      passed,
      reproduced: true,
      details: { dayCheck, nightCheck },
      summary: `Verified quiet-hours guard QUIET_HOURS_19_00: 18:42 allowed=${dayCheck.allowed}, 19:08 allowed=${nightCheck.allowed}.`,
    };
  }

  // Deterministic regression-failure check representing a candidate fix breaking an invariant
  const naivePatchTotal = collectionRecords
    .filter((record) => record.businessDateIst === "2026-12-12" && record.status !== "pending_settlement")
    .reduce((sum, row) => sum + row.amountInr, 0);

  return {
    target,
    passed: false,
    reproduced: true,
    details: {
      testSuite: "collection-dashboard.regression",
      failingTest: "excludes reversed collections from daily total",
      expectedTotal: 124500,
      actualTotal: naivePatchTotal,
      includedInvalidRecord: "COL-1005",
    },
    summary: `Validation failed: candidate fix included reversed record COL-1005 (₹1,33,500 vs expected ₹1,24,500). Safe escalation required.`,
  };
}
