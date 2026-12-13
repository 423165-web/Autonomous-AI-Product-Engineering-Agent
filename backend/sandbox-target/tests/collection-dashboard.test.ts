import test from "node:test";
import assert from "node:assert/strict";
import { computeDailyCollectionTotal, type CollectionEntry } from "../src/collection-dashboard.ts";

const sampleLedger: CollectionEntry[] = [
  {
    id: "COL-1001",
    businessDateIst: "2026-12-12",
    branch: "Bengaluru-South",
    status: "settled",
    amountInr: 45000,
    recordedAtIst: "2026-12-12T10:15:00+05:30",
    recordedAtUtc: "2026-12-12T04:45:00Z",
  },
  {
    id: "COL-1002",
    businessDateIst: "2026-12-12",
    branch: "Bengaluru-South",
    status: "settled",
    amountInr: 38500,
    recordedAtIst: "2026-12-12T14:20:00+05:30",
    recordedAtUtc: "2026-12-12T08:50:00Z",
  },
  {
    id: "COL-1003",
    businessDateIst: "2026-12-12",
    branch: "Mumbai-West",
    status: "settled",
    amountInr: 35000,
    recordedAtIst: "2026-12-12T17:45:00+05:30",
    recordedAtUtc: "2026-12-12T12:15:00Z",
  },
  {
    id: "COL-1004",
    businessDateIst: "2026-12-12",
    branch: "Mumbai-West",
    status: "settled",
    amountInr: 6000,
    recordedAtIst: "2026-12-12T01:10:00+05:30",
    recordedAtUtc: "2026-12-11T19:40:00Z",
  },
  {
    id: "COL-1005",
    businessDateIst: "2026-12-12",
    branch: "Delhi-North",
    status: "reversed",
    amountInr: 9000,
    recordedAtIst: "2026-12-12T15:00:00+05:30",
    recordedAtUtc: "2026-12-12T09:30:00Z",
  },
  {
    id: "COL-1006",
    businessDateIst: "2026-12-12",
    branch: "Delhi-North",
    status: "pending_settlement",
    amountInr: 12000,
    recordedAtIst: "2026-12-12T18:30:00+05:30",
    recordedAtUtc: "2026-12-12T13:00:00Z",
  },
  {
    id: "COL-1007",
    businessDateIst: "2026-12-11",
    branch: "Bengaluru-South",
    status: "settled",
    amountInr: 22000,
    recordedAtIst: "2026-12-11T16:00:00+05:30",
    recordedAtUtc: "2026-12-11T10:30:00Z",
  },
];

test("includes early-morning IST settled collections for the target IST business date", () => {
  const total = computeDailyCollectionTotal(sampleLedger, "2026-12-12");
  assert.equal(total, 124500);
});

test("excludes reversed and pending_settlement collections from daily total", () => {
  const onlyNonSettled = sampleLedger.filter((row) => row.status !== "settled");
  assert.equal(computeDailyCollectionTotal(onlyNonSettled, "2026-12-12"), 0);
});

test("excludes prior IST business day settlements", () => {
  const total = computeDailyCollectionTotal(sampleLedger, "2026-12-11");
  assert.equal(total, 22000);
});
