// The app's one definition of net savings (Overview, Cash flow, Matrices): income − ordinary expenses − investments.
// Investment buys are booked as EXPENSE transactions, so they are split out of spending first
// and then deducted exactly once.

import type { Transaction } from "@/hooks/use-expenses";

/** The fields the cash-flow figures need from a transaction. */
type Movement = Pick<Transaction, "date" | "amount" | "direction"> & {
  category?: { name: string } | null;
};

export interface CashflowTotals {
  income: number;
  /** Ordinary spending, investments excluded. */
  expense: number;
  investment: number;
}

const INVESTMENT_CATEGORY_RE =
  /invest|etf|stock|equit|azion|crypto|btc|fund|fond[oi]?|bond|obblig|pac|accumul/i;

/** Investment buys booked as expenses are capital moves, not spending. */
export const isInvestmentTx = (t: Movement) =>
  t.direction === "EXPENSE" && INVESTMENT_CATEGORY_RE.test(t.category?.name ?? "");

/** Adds one transaction to the bucket it belongs to. */
function addTo(totals: CashflowTotals, t: Movement) {
  if (t.direction === "INCOME") totals.income += t.amount;
  else if (isInvestmentTx(t)) totals.investment += t.amount;
  else totals.expense += t.amount;
}

/** Income, ordinary expenses and investments of a list of transactions. */
export function cashflowTotals(tx: Movement[]): CashflowTotals {
  const totals = { income: 0, expense: 0, investment: 0 };
  for (const t of tx) addTo(totals, t);
  return totals;
}

/** Per-month totals in ascending month order; months without transactions are absent. */
export function monthBuckets(tx: Movement[]): (CashflowTotals & { month: string })[] {
  const buckets = new Map<string, CashflowTotals & { month: string }>();
  for (const t of tx) {
    const month = t.date.slice(0, 7);
    const bucket = buckets.get(month) ?? { month, income: 0, expense: 0, investment: 0 };
    addTo(bucket, t);
    buckets.set(month, bucket);
  }
  return [...buckets.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/** What is left of the income once expenses and investments are paid; negative when they exceed it. */
export const netSavings = ({ income, expense, investment }: CashflowTotals) =>
  income - expense - investment;

/** Net savings as a percent of income; null without income. */
export const savingsPct = (net: number, income: number) => (income > 0 ? (net / income) * 100 : null);

/** Net savings as a whole percent of income; 0 without income. */
export const savingsRate = (totals: CashflowTotals) =>
  Math.round(savingsPct(netSavings(totals), totals.income) ?? 0);

/** Running net savings by month, their total, and what `thisMonth` (`yyyy-mm`) contributed. */
export function accumulatedSavings(tx: Movement[], thisMonth: string) {
  const series: number[] = [];
  let total = 0;
  let monthDelta = 0;
  for (const bucket of monthBuckets(tx)) {
    const net = netSavings(bucket);
    total += net;
    series.push(total);
    if (bucket.month === thisMonth) monthDelta = net;
  }
  return { total, series, monthDelta };
}
