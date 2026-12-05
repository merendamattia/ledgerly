import { expect, test } from "bun:test";
import { pensionSeries, summarizePension, unitPriceReturns, unitPriceStats } from "./pension.ts";

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
// Q1 remittance (3 payslips): 3 × (250 TFR + 20 employee + 60 employer) = 990.
const q1 = { date: d("2026-04-16"), tfr: 750, employee: 60, employer: 180 };
const q2 = { date: d("2026-07-16"), tfr: 750, employee: 60, employer: 180 };

test("summary before the first valuation: contributions only, no value or return", () => {
  const s = summarizePension([], [q1]);
  expect(s.value).toBeNull();
  expect(s.gain).toBeNull();
  expect(s.contributed).toEqual({ tfr: 750, employee: 60, employer: 180, total: 990 });
  expect(s.pending).toBe(990);
});

test("return counts only contributions the valuation can include; later ones are pending", () => {
  const s = summarizePension(
    [
      { date: d("2026-05-31"), value: 1000 },
      { date: d("2026-06-30"), value: 1020, units: 52.3 },
    ],
    [q1, q2],
  );
  expect(s.value).toBe(1020);
  expect(s.valueDate).toBe("2026-06-30");
  expect(s.units).toBe(52.3);
  expect(s.contributed.total).toBe(1980);
  expect(s.pending).toBe(990); // q2 credited after the June statement
  expect(s.gain).toBe(30); // 1020 − 990, not 1020 − 1980
  expect(s.gainPct).toBeCloseTo(3.0303, 3);
});

test("series stacks cumulative sources and carries the last official value forward", () => {
  const series = pensionSeries([{ date: d("2026-05-31"), value: 1000 }], [q1, q2]);
  expect(series.map((p) => p.date)).toEqual(["2026-04-16", "2026-05-31", "2026-07-16"]);
  expect(series[0]).toMatchObject({ tfr: 750, employee: 60, employer: 180, contributed: 990, value: null });
  expect(series[1]).toMatchObject({ contributed: 990, value: 1000, covered: 990 });
  // q2 arrives after the statement: the value doesn't include it yet.
  expect(series[2]).toMatchObject({ tfr: 1500, contributed: 1980, value: 1000, covered: 990 });
});

// Fon.Te. Dinamico month-end unit values (public table).
const prices = [
  ["2024-11-30", 23.945],
  ["2024-12-31", 23.735],
  ["2025-01-31", 24.275],
  ["2025-02-28", 24.344],
  ["2025-11-30", 25.39],
  ["2025-12-31", 25.472],
  ["2026-01-31", 25.558],
  ["2026-02-28", 26.112],
].map(([date, price]) => ({ date: d(date as string), price: price as number }));

test("unit price stats: month, year-to-date, 12 months and since the first price", () => {
  const s = unitPriceStats(prices);
  expect(s.latest).toEqual({ date: "2026-02-28", price: 26.112 });
  expect(s.monthPct).toBeCloseTo((26.112 / 25.558 - 1) * 100, 6);
  expect(s.ytdPct).toBeCloseTo((26.112 / 25.472 - 1) * 100, 6); // vs Dec 2025 close
  expect(s.oneYearPct).toBeCloseTo((26.112 / 24.344 - 1) * 100, 6); // vs Feb 2025
  expect(s.sincePct).toBeCloseTo((26.112 / 23.945 - 1) * 100, 6);
  expect(unitPriceStats([]).latest).toBeNull();
});

test("unit price returns: per-month changes need the previous month; years chain on December", () => {
  const years = unitPriceReturns(prices);
  expect(years.map((y) => y.year)).toEqual([2026, 2025, 2024]);
  const [y2026, y2025, y2024] = years;
  expect(y2026.months[0]).toBeCloseTo((25.558 / 25.472 - 1) * 100, 6);
  expect(y2026.months.slice(2).every((m) => m == null)).toBe(true);
  expect(y2025.months[10]).toBeNull(); // Oct 2025 missing: no November change
  expect(y2025.yearPct).toBeCloseTo((25.472 / 23.735 - 1) * 100, 6);
  // First, partial year: from its first price.
  expect(y2024.months[10]).toBeNull();
  expect(y2024.yearPct).toBeCloseTo((23.735 / 23.945 - 1) * 100, 6);
});
