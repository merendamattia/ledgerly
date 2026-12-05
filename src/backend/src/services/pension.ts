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

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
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
    };
  });
}
