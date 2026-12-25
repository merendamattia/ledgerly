import { expect, test } from "bun:test";
import { accumulatedSavings, cashflowTotals, monthBuckets, netSavings, savingsPct, savingsRate } from "./savings";

/** A synthetic movement; the category name decides whether an expense is an investment. */
const tx = (date: string, direction: "INCOME" | "EXPENSE", amount: number, category: string | null = null) => ({
  date,
  direction,
  amount,
  category: category ? { name: category } : null,
});

test("investments are deducted from net savings exactly once", () => {
  const totals = cashflowTotals([
    tx("2026-03-01", "INCOME", 1000, "salary"),
    tx("2026-03-05", "EXPENSE", 200, "groceries"),
    tx("2026-03-10", "EXPENSE", 300, "investments"),
  ]);
  expect(totals).toEqual({ income: 1000, expense: 200, investment: 300 });
  expect(netSavings(totals)).toBe(500);
  expect(savingsRate(totals)).toBe(50);
});

test("without investments net savings is income minus expenses", () => {
  const totals = cashflowTotals([tx("2026-03-01", "INCOME", 1000), tx("2026-03-05", "EXPENSE", 200)]);
  expect(netSavings(totals)).toBe(800);
  expect(savingsRate(totals)).toBe(80);
});

test("investing more than what is left turns net savings and the rate negative", () => {
  const totals = { income: 1000, expense: 800, investment: 300 };
  expect(netSavings(totals)).toBe(-100);
  expect(savingsRate(totals)).toBe(-10);
});

test("the rate stays 0 without income, while net savings still counts the outflows", () => {
  const totals = { income: 0, expense: 50, investment: 100 };
  expect(netSavings(totals)).toBe(-150);
  expect(savingsRate(totals)).toBe(0);
  // Matrices show a dash instead of a rate for a column without income.
  expect(savingsPct(-150, 0)).toBeNull();
});

test("accumulated savings, its series and the month delta follow the same formula", () => {
  const movements = [
    // Out of order on purpose: the series is by month, not by input position.
    tx("2026-03-02", "INCOME", 1000),
    tx("2026-03-09", "EXPENSE", 900),
    tx("2026-03-20", "EXPENSE", 400, "etf"),
    tx("2026-01-02", "INCOME", 1000),
    tx("2026-01-09", "EXPENSE", 200),
    tx("2026-01-20", "EXPENSE", 300, "etf"),
  ];
  expect(accumulatedSavings(movements, "2026-03")).toEqual({ total: 200, series: [500, 200], monthDelta: -300 });
  expect(accumulatedSavings(movements, "2026-03").total).toBe(netSavings(cashflowTotals(movements)));
  expect(monthBuckets(movements).map(netSavings)).toEqual([500, -300]);
});

test("the month delta is the calendar month's, 0 when it has no movements yet", () => {
  const movements = [tx("2026-01-02", "INCOME", 1000)];
  expect(accumulatedSavings(movements, "2026-02")).toEqual({ total: 1000, series: [1000], monthDelta: 0 });
  expect(accumulatedSavings([], "2026-02")).toEqual({ total: 0, series: [], monthDelta: 0 });
});
