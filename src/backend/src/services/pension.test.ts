import { expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { markedValues, newContributions, pensionSeries, summarizePension, unitPriceStats } from "./pension.ts";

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

test("value follows unit prices after a valuation with units, until the next valuation", () => {
  const vals = [
    { date: d("2026-05-31"), value: 1000, units: 40 },
    { date: d("2026-07-31"), value: 1100, units: 42 },
  ];
  const ps = [
    { date: d("2026-05-31"), price: 25 },
    { date: d("2026-06-30"), price: 26 },
    { date: d("2026-07-31"), price: 26.2 },
    { date: d("2026-08-31"), price: 27 },
  ];
  const marks = markedValues(vals, ps).map((m) => [m.date.toISOString().slice(0, 10), m.value, m.official]);
  expect(marks).toEqual([
    ["2026-05-31", 1000, true],
    ["2026-06-30", 1040, false], // 40 × 26
    ["2026-07-31", 1100, true],
    ["2026-08-31", 1134, false], // 42 × 27
  ]);
  // q2 (Jul 16) is covered by the Jul 31 statement; Aug mark keeps that coverage.
  const s = summarizePension(vals, [q1, q2], ps);
  expect(s).toMatchObject({ value: 1134, valueDate: "2026-08-31", pending: 0, gain: 1134 - 1980 });
  const series = pensionSeries(vals, [q1, q2], ps);
  expect(series.at(-1)).toMatchObject({ date: "2026-08-31", value: 1134, covered: 1980 });
  // Without units there is nothing to mark.
  expect(markedValues([{ date: d("2026-05-31"), value: 1000 }], ps)).toHaveLength(1);
});

test("an imported contribution is new unless an equal one is recorded, counted one for one", () => {
  const day = new Date("2026-01-31T00:00:00Z");
  const recorded = (tfr: string, note: string | null = null) =>
    ({ date: day, tfr: new Prisma.Decimal(tfr), employee: new Prisma.Decimal("0"), employer: new Prisma.Decimal("0"), note });
  const row = (tfr: number, note: string | null = null) => ({ date: day, tfr, employee: 0, employer: 0, note });
  // Sent again: nothing is new. A second equal row is a second payment.
  expect(newContributions([recorded("152.30")], [row(152.3)])).toEqual([]);
  expect(newContributions([recorded("152.30")], [row(152.3), row(152.3)])).toHaveLength(1);
  expect(newContributions([recorded("152.30", "payslip")], [row(152.3, "bonus")])).toHaveLength(1);
  // 0.015 is stored as 0.02: it must match what the column holds, not the float's 0.01.
  expect(newContributions([recorded("0.02")], [row(0.015)])).toEqual([]);
});
