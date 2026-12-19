import { settingsRepository } from "../repositories/settings.ts";
import { cashSnapshotRepository } from "../repositories/cashSnapshot.ts";
import { cashAccountRepository } from "../repositories/cashAccount.ts";
import { debtSnapshotRepository } from "../repositories/debtSnapshot.ts";
import { debtRepository } from "../repositories/debt.ts";
import { pensionValueHistory } from "./pension.ts";
import { getFxRate } from "./market/fx.ts";
import { computeInvestmentHistory } from "./investmentHistory.ts";

type FxRateResolver = (base: string, quote: string) => Promise<number>;

export interface NetWorthPoint {
  date: string; // yyyy-mm-dd
  cash: number;
  credits: number;
  otherAssets: number;
  pension: number;
  investments: number;
  debts: number;
  totalValue: number;
}

/**
 * Formats a Date as the yyyy-mm-dd key used by net-worth history points.
 */
function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

type Step = { date: number; value: number };

/** Read each sorted balance history once as the caller advances through UTC days. */
function dailyTotal(histories: Iterable<Step[]>) {
  const cursors = Array.from(histories, (steps) => ({ steps, next: 0, value: 0 }));
  return (day: number) => {
    let total = 0;
    for (const cursor of cursors) {
      const { steps } = cursor;
      while (cursor.next < steps.length && steps[cursor.next].date <= day) {
        cursor.value = steps[cursor.next++].value;
      }
      total += cursor.value;
    }
    return total;
  };
}

/**
 * Daily net-worth series in base currency, from the earliest recorded event to
 * today. Investments come from price history; cash and debts are step functions
 * driven by their dated snapshots (a value applies from its snapshot day onward).
 */
export async function computeNetWorthHistory(
  userId: string,
  resolveFxRate: FxRateResolver = getFxRate,
): Promise<NetWorthPoint[]> {
  const [baseCurrency, inv, cashSnaps, debtSnaps, accounts, debtsRows, pensionVals] =
    await Promise.all([
      settingsRepository.baseCurrency(userId),
      computeInvestmentHistory(userId, resolveFxRate),
      cashSnapshotRepository.history(userId),
      debtSnapshotRepository.history(userId),
      cashAccountRepository.list(userId),
      debtRepository.list(userId),
      pensionValueHistory(userId),
    ]);
  const invByDate = new Map(inv.map((p) => [p.date, p.value]));
  const accountsById = new Map(accounts.map((a) => [a.id, a]));

  const currencies = new Set<string>();
  for (const snapshot of cashSnaps) currencies.add(snapshot.cashAccount.currency);
  for (const account of accounts) currencies.add(account.currency);
  for (const snapshot of debtSnaps) currencies.add(snapshot.debt.currency);
  for (const debt of debtsRows) currencies.add(debt.currency);
  for (const v of pensionVals) currencies.add(v.fund.currency);
  const fxByCurrency = new Map<string, number>(
    await Promise.all(
      [...currencies].map(async (currency) => [
        currency,
        await resolveFxRate(currency, baseCurrency),
      ] as const),
    ),
  );
  const fx = (cur: string) => fxByCurrency.get(cur) ?? 1;

  /**
   * Converts a Date to a UTC-midnight timestamp for step-function comparisons.
   */
  function dayMsOf(d: Date): number {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }

  // Per-account / per-debt ascending step series (already in base currency).
  // Steps come from dated snapshots plus a final step at the row's current value
  // (from its updatedAt day) so the live balance flows into the latest points.
  const cashByAccount = new Map<string, Step[]>();
  for (const s of cashSnaps) {
    const arr = cashByAccount.get(s.cashAccountId) ?? [];
    arr.push({ date: dayMsOf(s.date), value: Number(s.balance) * fx(s.cashAccount.currency) });
    cashByAccount.set(s.cashAccountId, arr);
  }
  for (const a of accounts) {
    const arr = cashByAccount.get(a.id) ?? [];
    arr.push({ date: dayMsOf(a.updatedAt), value: Number(a.balance) * fx(a.currency) });
    arr.sort((x, y) => x.date - y.date);
    cashByAccount.set(a.id, arr);
  }
  const debtById = new Map<string, Step[]>();
  for (const s of debtSnaps) {
    const arr = debtById.get(s.debtId) ?? [];
    arr.push({ date: dayMsOf(s.date), value: Number(s.amount) * fx(s.debt.currency) });
    debtById.set(s.debtId, arr);
  }
  for (const d of debtsRows) {
    const arr = debtById.get(d.id) ?? [];
    arr.push({ date: dayMsOf(d.updatedAt), value: Number(d.amount) * fx(d.currency) });
    arr.sort((x, y) => x.date - y.date);
    debtById.set(d.id, arr);
  }

  // Pension: each fund's value (official or unit-price mark) applies from its date onward.
  const pensionByFund = new Map<string, Step[]>();
  for (const v of pensionVals) {
    const arr = pensionByFund.get(v.fundId) ?? [];
    arr.push({ date: dayMsOf(v.date), value: Number(v.value) * fx(v.fund.currency) });
    pensionByFund.set(v.fundId, arr);
  }

  const starts: number[] = [];
  if (inv.length) starts.push(new Date(inv[0].date).getTime());
  for (const arr of cashByAccount.values()) if (arr.length) starts.push(arr[0].date);
  for (const arr of debtById.values()) if (arr.length) starts.push(arr[0].date);
  for (const arr of pensionByFund.values()) if (arr.length) starts.push(arr[0].date);
  if (starts.length === 0) return [];
  const startMs = Math.min(...starts);

  const liquid: Step[][] = [];
  const credit: Step[][] = [];
  const assets: Step[][] = [];
  for (const [id, steps] of cashByAccount) {
    const account = accountsById.get(id);
    if (account?.category === "CREDIT") credit.push(steps);
    else if (account?.category === "OTHER_ASSET") assets.push(steps);
    else if (account?.type !== "BROKER") liquid.push(steps);
  }
  const cashAt = dailyTotal(liquid);
  const creditsAt = dailyTotal(credit);
  const assetsAt = dailyTotal(assets);
  const debtsAt = dailyTotal(debtById.values());
  const pensionAt = dailyTotal(pensionByFund.values());

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const start = new Date(startMs);
  const day = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));

  const points: NetWorthPoint[] = [];
  for (; day.getTime() <= today.getTime(); day.setUTCDate(day.getUTCDate() + 1)) {
    const dayMs = day.getTime();

    const date = isoDay(day);
    const cash = cashAt(dayMs);
    const credits = creditsAt(dayMs);
    const otherAssets = assetsAt(dayMs);
    const debts = debtsAt(dayMs);
    const pension = pensionAt(dayMs);
    const investments = invByDate.get(date) ?? 0;
    points.push({
      date,
      cash,
      credits,
      otherAssets,
      pension,
      investments,
      debts,
      totalValue: cash + credits + otherAssets + pension + investments - debts,
    });
  }
  return points;
}
