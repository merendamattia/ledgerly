import { expect, test } from "bun:test";
import { pensionSeries, summarizePension } from "./pension.ts";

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
