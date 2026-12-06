import { Prisma } from "@prisma/client";
import { pensionRepository } from "../repositories/pension.ts";

export interface ValuationInput {
  date: Date;
  value: number;
}

export interface ContributionInput {
  date: Date;
  tfr: number;
  employee: number;
  employer: number;
}

export interface PensionPoint {
  date: string; // yyyy-mm-dd
  tfr: number; // cumulative, fund currency
  employee: number;
  employer: number;
  contributed: number; // tfr + employee + employer
  value: number | null; // latest official valuation on/before date, null before the first
  /** Contributions the `value` already includes (dated on/before its valuation). */
  covered: number;
}

export interface PensionSummary {
  value: number | null; // latest valuation marked to the newest unit price, null before the first
  valueDate: string | null;
  units: number | null;
  contributed: { tfr: number; employee: number; employer: number; total: number };
  /** Contributions dated after the latest valuation: not reflected in `value` yet. */
  pending: number;
  /** value − contributions up to the valuation date (null before the first valuation). */
  gain: number | null;
  gainPct: number | null;
}

export interface UnitPriceInput {
  date: Date;
  price: number;
}

export interface UnitPriceStats {
  latest: { date: string; price: number } | null;
  /** % change vs the previous month's price (null without one). */
  monthPct: number | null;
  /** % since the last price of the previous year (or the first price this year). */
  ytdPct: number | null;
  /** % vs the price twelve months earlier. */
  oneYearPct: number | null;
  /** % since the first recorded price. */
  sincePct: number | null;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const pct = (to: number, from: number | null | undefined) =>
  from == null || from === 0 ? null : (to / from - 1) * 100;
const total = (c: ContributionInput) => c.tfr + c.employee + c.employer;
const byDate = <T extends { date: Date }>(rows: T[]) => [...rows].sort((a, b) => a.date.getTime() - b.date.getTime());

export interface MarkedValue {
  date: Date;
  value: number;
  /** true for a statement valuation, false for units × a later public unit price. */
  official: boolean;
}

/**
 * The fund's value over time: each official valuation, then — when it records its
 * units — units × every unit price published after it (until the next valuation),
 * so the value follows the compartment between statements. Oldest first.
 */
export function markedValues(
  valuations: (ValuationInput & { units?: number | null })[],
  prices: UnitPriceInput[],
): MarkedValue[] {
  const vals = byDate(valuations);
  const ps = byDate(prices);
  return vals.flatMap((v, i) => {
    const official = { date: v.date, value: v.value, official: true };
    if (!v.units) return [official];
    const from = v.date.getTime();
    const to = vals[i + 1]?.date.getTime() ?? Infinity;
    const marks = ps
      .filter((p) => p.date.getTime() > from && p.date.getTime() < to)
      .map((p) => ({ date: p.date, value: v.units! * p.price, official: false }));
    return [official, ...marks];
  });
}

/**
 * Pure summary of one fund. Value is the latest official valuation marked to the
 * newest unit price (units × price). Return compares it against only the
 * contributions it can already include (dated on/before the valuation), so a
 * remittance credited after the last statement shows as pending, not as a loss.
 */
export function summarizePension(
  valuations: (ValuationInput & { units?: number | null })[],
  contributions: ContributionInput[],
  prices: UnitPriceInput[] = [],
): PensionSummary {
  const latest = byDate(valuations).at(-1);
  const contributed = { tfr: 0, employee: 0, employer: 0, total: 0 };
  let covered = 0;
  let pending = 0;
  for (const c of contributions) {
    contributed.tfr += c.tfr;
    contributed.employee += c.employee;
    contributed.employer += c.employer;
    contributed.total += total(c);
    if (latest && c.date.getTime() <= latest.date.getTime()) covered += total(c);
    else pending += total(c);
  }
  if (!latest) {
    return { value: null, valueDate: null, units: null, contributed, pending, gain: null, gainPct: null };
  }
  // Current value follows the unit price; pending contributions bought no units yet.
  const current = markedValues(valuations, prices).at(-1)!;
  const gain = current.value - covered;
  return {
    value: current.value,
    valueDate: isoDay(current.date),
    units: latest.units ?? null,
    contributed,
    pending,
    gain,
    gainPct: covered > 0 ? (gain / covered) * 100 : null,
  };
}

/**
 * Chart series: one point per date with a valuation, a unit price after a valuation
 * with units, or a contribution, carrying cumulative contributions by source and
 * the fund's value at that date (see `markedValues`).
 */
export function pensionSeries(
  valuations: (ValuationInput & { units?: number | null })[],
  contributions: ContributionInput[],
  prices: UnitPriceInput[] = [],
): PensionPoint[] {
  const marks = markedValues(valuations, prices);
  const dates = [...new Set([...marks, ...contributions].map((e) => isoDay(e.date)))].sort();
  const cons = byDate(contributions);
  const sums = { tfr: 0, employee: 0, employer: 0 };
  let ci = 0;
  let mi = -1;
  let covered = 0;
  return dates.map((date) => {
    while (ci < cons.length && isoDay(cons[ci].date) <= date) {
      sums.tfr += cons[ci].tfr;
      sums.employee += cons[ci].employee;
      sums.employer += cons[ci].employer;
      ci++;
    }
    const contributed = sums.tfr + sums.employee + sums.employer;
    // Every mark date is in `dates`; only an official valuation absorbs contributions.
    while (mi + 1 < marks.length && isoDay(marks[mi + 1].date) <= date) {
      mi++;
      if (marks[mi].official) covered = contributed;
    }
    return { date, ...sums, contributed, value: mi >= 0 ? marks[mi].value : null, covered };
  });
}

/** Last price of each calendar month, keyed `year * 12 + month`, oldest first. */
function monthlyCloses(prices: UnitPriceInput[]): Map<number, number> {
  const sorted = byDate(prices);
  const byMonth = new Map<number, number>();
  for (const p of sorted) byMonth.set(p.date.getUTCFullYear() * 12 + p.date.getUTCMonth(), p.price);
  return byMonth;
}

/**
 * Headline returns of the compartment from its public unit prices. Periods are
 * month-based (a fund publishes one value per month), so "1 year" compares the
 * latest month with the same month a year earlier.
 */
export function unitPriceStats(prices: UnitPriceInput[]): UnitPriceStats {
  const sorted = byDate(prices);
  const last = sorted.at(-1);
  if (!last) return { latest: null, monthPct: null, ytdPct: null, oneYearPct: null, sincePct: null };
  const closes = monthlyCloses(sorted);
  const key = last.date.getUTCFullYear() * 12 + last.date.getUTCMonth();
  const year = last.date.getUTCFullYear();
  const prevYearEnd = closes.get(year * 12 - 1);
  // Without last year's close, a partial first year counts from its first price.
  const firstIdx = sorted.findIndex((p) => p.date.getUTCFullYear() === year);
  const ytdBase = prevYearEnd ?? (firstIdx < sorted.length - 1 ? sorted[firstIdx].price : null);
  return {
    latest: { date: isoDay(last.date), price: last.price },
    monthPct: pct(last.price, closes.get(key - 1)),
    ytdPct: pct(last.price, ytdBase),
    oneYearPct: pct(last.price, closes.get(key - 12)),
    sincePct: sorted.length > 1 ? pct(last.price, sorted[0].price) : null,
  };
}

type ContributionRow = { date: Date; tfr: unknown; employee: unknown; employer: unknown; note?: string | null };
// Two decimals as the column rounds them: 0.015 is stored as 0.02, where the float's own toFixed says 0.01.
const cents = (amount: unknown) => new Prisma.Decimal(String(amount)).toFixed(2);
const contributionKey = (c: ContributionRow) => [isoDay(c.date), cents(c.tfr), cents(c.employee), cents(c.employer), c.note ?? ""].join("|");

/**
 * The rows of an imported table that are not recorded yet. Contributions have no natural key, so a
 * row counts as recorded once for every recorded contribution equal to it (same day, amounts and
 * note): sending the same table again adds nothing, and two equal rows in one table stay two.
 */
export function newContributions<T extends ContributionRow>(recorded: ContributionRow[], rows: T[]): T[] {
  const left = new Map<string, number>();
  for (const c of recorded) left.set(contributionKey(c), (left.get(contributionKey(c)) ?? 0) + 1);
  return rows.filter((row) => {
    const key = contributionKey(row);
    const matches = left.get(key) ?? 0;
    if (matches) left.set(key, matches - 1);
    return !matches;
  });
}

/** Imports a table of contributions in one transaction; null when the fund is not the user's. */
export async function importPensionContributions(
  userId: string,
  fundId: string,
  rows: (ContributionInput & { note?: string | null })[],
) {
  const imported = await pensionRepository.addContributions(userId, fundId, (recorded) => newContributions(recorded, rows));
  return imported == null ? null : { imported, skipped: rows.length - imported };
}

/** Every fund of the user with its history, summary and chart series. */
export async function listPensionFunds(userId: string) {
  const funds = await pensionRepository.listFunds(userId);
  return funds.map((fund) => {
    const valuations = fund.valuations.map((v) => ({
      id: v.id,
      date: v.date,
      value: Number(v.value),
      units: v.units == null ? null : Number(v.units),
      note: v.note,
    }));
    const contributions = fund.contributions.map((c) => ({
      id: c.id,
      date: c.date,
      tfr: Number(c.tfr),
      employee: Number(c.employee),
      employer: Number(c.employer),
      note: c.note,
    }));
    const unitPrices = fund.unitPrices.map((p) => ({ id: p.id, date: p.date, price: Number(p.price) }));
    return {
      id: fund.id,
      name: fund.name,
      currency: fund.currency,
      note: fund.note,
      valuations: valuations.map((v) => ({ ...v, date: isoDay(v.date) })).reverse(), // newest first
      contributions: contributions
        .map((c) => ({ ...c, date: isoDay(c.date), total: total(c) }))
        .reverse(),
      summary: summarizePension(valuations, contributions, unitPrices),
      series: pensionSeries(valuations, contributions, unitPrices),
      unitPrices: unitPrices.map((p) => ({ ...p, date: isoDay(p.date) })).reverse(), // newest first
      unitStats: unitPriceStats(unitPrices),
    };
  });
}

/**
 * Every fund's value history for net worth, snapshots and matrices: official
 * valuations marked to later unit prices, shaped like valuation rows, oldest first.
 */
export async function pensionValueHistory(userId: string) {
  const [rows, priced] = await Promise.all([
    pensionRepository.valuationHistory(userId),
    pensionRepository.unitPriceHistory(userId),
  ]);
  const prices = new Map(
    priced.map((f) => [f.id, f.unitPrices.map((p) => ({ date: p.date, price: Number(p.price) }))]),
  );
  const byFund = Map.groupBy(rows, (r) => r.fundId);
  return [...byFund].flatMap(([fundId, vals]) =>
    markedValues(
      vals.map((v) => ({ date: v.date, value: Number(v.value), units: v.units == null ? null : Number(v.units) })),
      prices.get(fundId) ?? [],
    ).map((m) => ({ fundId, date: m.date, value: m.value, fund: vals[0].fund })),
  ).sort((a, b) => a.date.getTime() - b.date.getTime());
}
