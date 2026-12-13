export type CollectionEntry = {
  id: string;
  businessDateIst: string;
  branch: string;
  status: "settled" | "pending_settlement" | "reversed";
  amountInr: number;
  recordedAtIst: string;
  recordedAtUtc: string;
};

/**
 * Aggregates settled collection amounts for a business date.
 * Intentional demo defect: slices UTC date instead of IST business date.
 */
export function computeDailyCollectionTotal(records: CollectionEntry[], targetDate: string): number {
  return records
    .filter((record) => record.status === "settled" && record.recordedAtUtc.slice(0, 10) === targetDate)
    .reduce((sum, record) => sum + record.amountInr, 0);
}
