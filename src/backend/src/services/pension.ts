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
  value: number | null; // latest official valuation, null before the first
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

export interface UnitPriceYear {
  year: number;
  /** Jan..Dec: % change of that month's last price vs the previous month's. */
  months: (number | null)[];
  /** % for the year: vs the previous year's last price, else the year's first price. */
  yearPct: number | null;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const pct = (to: number, from: number | null | undefined) =>
  from == null || from === 0 ? null : (to / from - 1) * 100;
const total = (c: ContributionInput) => c.tfr + c.employee + c.employer;

/**
 * Pure summary of one fund. Return compares the official value against only the
 * contributions it can already include (dated on/before the valuation), so a
 * remittance credited after the last statement shows as pending, not as a loss.
 */
export function summarizePension(
  valuations: (ValuationInput & { units?: number | null })[],
  contributions: ContributionInput[],
): PensionSummary {
  const latest = [...valuations].sort((a, b) => a.date.getTime() - b.date.getTime()).at(-1);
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
  const gain = latest.value - covered;
  return {
    value: latest.value,
    valueDate: isoDay(latest.date),
    units: latest.units ?? null,
    contributed,
    pending,
    gain,
    gainPct: covered > 0 ? (gain / covered) * 100 : null,
  };
}

/**
 * Chart series: one point per date with a valuation or a contribution, carrying
 * cumulative contributions by source and the last known official value.
 */
export function pensionSeries(
  valuations: ValuationInput[],
  contributions: ContributionInput[],
): PensionPoint[] {
  const dates = [...new Set([...valuations, ...contributions].map((e) => isoDay(e.date)))].sort();
  const vals = [...valuations].sort((a, b) => a.date.getTime() - b.date.getTime());
  const cons = [...contributions].sort((a, b) => a.date.getTime() - b.date.getTime());
  const sums = { tfr: 0, employee: 0, employer: 0 };
  let ci = 0;
  let vi = -1;
  let covered = 0;
  return dates.map((date) => {
    while (ci < cons.length && isoDay(cons[ci].date) <= date) {
      sums.tfr += cons[ci].tfr;
      sums.employee += cons[ci].employee;
      sums.employer += cons[ci].employer;
      ci++;
    }
    const contributed = sums.tfr + sums.employee + sums.employer;
    // Every valuation date is in `dates`, so vi advances on its own date.
    while (vi + 1 < vals.length && isoDay(vals[vi + 1].date) <= date) {
      vi++;
      covered = contributed;
    }
    return { date, ...sums, contributed, value: vi >= 0 ? vals[vi].value : null, covered };
  });
}

/** Last price of each calendar month, keyed `year * 12 + month`, oldest first. */
function monthlyCloses(prices: UnitPriceInput[]): Map<number, number> {
  const sorted = [...prices].sort((a, b) => a.date.getTime() - b.date.getTime());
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
  const sorted = [...prices].sort((a, b) => a.date.getTime() - b.date.getTime());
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

/** Month-by-month and yearly returns, newest year first. */
export function unitPriceReturns(prices: UnitPriceInput[]): UnitPriceYear[] {
  const closes = monthlyCloses(prices);
  if (closes.size === 0) return [];
  const keys = [...closes.keys()];
  const firstYear = Math.floor(Math.min(...keys) / 12);
  const lastYear = Math.floor(Math.max(...keys) / 12);
  const years: UnitPriceYear[] = [];
  for (let year = lastYear; year >= firstYear; year--) {
    const months = Array.from({ length: 12 }, (_, m) => {
      const close = closes.get(year * 12 + m);
      return close == null ? null : pct(close, closes.get(year * 12 + m - 1));
    });
    const inYear = keys.filter((k) => Math.floor(k / 12) === year).sort((a, b) => a - b);
    const end = closes.get(inYear.at(-1)!)!;
    const base = closes.get(year * 12 - 1) ?? (inYear.length > 1 ? closes.get(inYear[0]) : null);
    years.push({ year, months, yearPct: pct(end, base) });
  }
  return years;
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
      summary: summarizePension(valuations, contributions),
      series: pensionSeries(valuations, contributions),
      unitPrices: unitPrices.map((p) => ({ ...p, date: isoDay(p.date) })).reverse(), // newest first
      unitStats: unitPriceStats(unitPrices),
      unitReturns: unitPriceReturns(unitPrices),
    };
  });
}
