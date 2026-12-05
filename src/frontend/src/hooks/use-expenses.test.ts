import { expect, test } from "bun:test";
import { keepWhileLimitGrows } from "./use-expenses";

const rows = [{ id: "a" }];
const key = (filters: object) => ({ queryKey: ["expenses", filters] as const });

test("Load more keeps the shown rows only while the same list grows", () => {
  const filters: { limit?: number } & Record<string, unknown> = { from: "2026-01-01", kind: "EXPENSE", limit: 100 };
  const next = keepWhileLimitGrows<typeof rows>(filters);
  // Same filters (any key order), bigger limit: keep the rows so the scroll position holds.
  expect(next(rows, key({ kind: "EXPENSE", from: "2026-01-01", limit: 50 }))).toBe(rows);
  // Another filter: start from the loading state.
  expect(next(rows, key({ from: "2026-01-01", kind: "INCOME", limit: 50 }))).toBeUndefined();
  // The limit went back down (a reset): no stale longer page.
  const reset: { limit?: number } & Record<string, unknown> = { kind: "EXPENSE", limit: 50 };
  expect(keepWhileLimitGrows<typeof rows>(reset)(rows, key({ kind: "EXPENSE", limit: 100 }))).toBeUndefined();
  // First load.
  expect(next(undefined, undefined)).toBeUndefined();
});
