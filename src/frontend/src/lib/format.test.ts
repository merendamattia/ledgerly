import { afterEach, expect, test } from "bun:test";
import {
  axisBounds,
  compactMoney,
  formatDate,
  formatDateTime,
  formatMoney,
  formatMonthYear,
  formatNumber,
  formatTime,
  titleCase,
  setFormatLocale,
  toDate,
} from "./format";

// A failed assertion must not leave the next test in Italian.
afterEach(() => setFormatLocale("en"));

test("formatMoney trims cents for large amounts and keeps small cents", () => {
  expect(formatMoney(1234.56, "EUR")).toBe("€1,235");
  expect(formatMoney(12.34, "EUR")).toBe("€12.34");
  expect(formatMoney(1000, "EUR")).toBe("€1,000"); // exactly 1000 → no cents
  expect(formatMoney(999.5, "EUR")).toBe("€999.50"); // below 1000 → cents kept
  expect(formatMoney(89, "EUR")).toBe("€89"); // whole amount → no ",00"
  expect(formatMoney(0.004, "EUR")).toBe("€0"); // rounds to a whole cent count
  expect(formatMoney(-0, "EUR")).toBe("€0"); // never "-€0"
  expect(formatMoney(-0.001, "EUR")).toBe("€0");
});

test("axisBounds pads both ends by a step and rounds to that step", () => {
  // The reported case: 60k–76k window → 55k–85k, not 40k–100k.
  const b = axisBounds([60_155, 68_000, 76_155]);
  expect(b.min).toBe(55_000);
  expect(b.max).toBe(85_000);
  expect(b.ticks[0]).toBe(55_000);
  expect(b.ticks.at(-1)).toBe(85_000);
  // Data sits strictly inside the bounds so the line never hugs either edge.
  expect(b.min).toBeLessThan(60_155);
  expect(b.max).toBeGreaterThan(76_155);

  expect(axisBounds([]).max).toBe(0);
  expect(axisBounds([0, 40_000, 80_000]).min).toBe(0); // never goes below zero
});

test("formatNumber respects explicit precision", () => {
  expect(formatNumber(1234.56)).toBe("1,235");
  expect(formatNumber(1234.56, 2)).toBe("1,234.56");
  expect(formatNumber(1234.56, 4)).toBe("1,234.56");
});

test("date labels stay stable for dense UI rows and pickers", () => {
  expect(formatDate("2026-06-14")).toBe("14 Jun 2026");
  expect(formatMonthYear("2026-06-01")).toBe("June 2026");
});

test("compactMoney uses compact currency labels for chart axes", () => {
  expect(compactMoney(45_000, "EUR")).toBe("€45K");
});

test("money, numbers and dates follow the active application locale", () => {
  setFormatLocale("it");
  expect(formatMoney(12345.67, "EUR")).toBe("12.346\u202f€");
  expect(formatNumber(12345.67, 2)).toBe("12.345,67");
  expect(formatDate("2026-06-14")).toBe("14 giu 2026");
  expect(formatMonthYear("2026-06-01")).toBe("giugno 2026");
  setFormatLocale("en");
});

test("titleCase capitalizes each word of a stored category name", () => {
  expect(titleCase("affitti attivi")).toBe("Affitti Attivi");
  expect(titleCase("ETF")).toBe("ETF");
  expect(titleCase("èlite")).toBe("Èlite");
});

test("a YYYY-MM-DD string is that calendar day in any time zone", () => {
  const originalTz = process.env.TZ;
  try {
    for (const zone of ["America/Los_Angeles", "UTC", "Pacific/Auckland"]) {
      process.env.TZ = zone;
      const day = toDate("2026-06-14");
      expect([day.getFullYear(), day.getMonth(), day.getDate()]).toEqual([2026, 5, 14]);
    }
  } finally {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  }
});

test("numericDate writes DD/MM/YYYY", async () => {
  const { numericDate } = await import("./format");
  expect(numericDate("2026-12-06")).toBe("06/12/2026");
  expect(numericDate("2026-01-31")).toBe("31/01/2026");
});

test("formatDateTime can show seconds without affecting minute-only formatting in the active locale", () => {
  const time = new Date(2026, 5, 14, 9, 8, 7);
  setFormatLocale("it");
  expect(formatDateTime(time, { seconds: true })).toMatch(/^14 giu 2026.*09:08:07$/);
  expect(formatDateTime(time)).toMatch(/^14 giu 2026.*09:08$/);
  expect(formatDateTime(time, { seconds: false })).toBe(formatDateTime(time));
});

test("formatTime gives the time of day alone, with seconds for audit rows", () => {
  expect(formatTime(new Date(2026, 5, 14, 9, 8, 7), { seconds: true })).toBe("09:08:07");
  expect(formatTime(new Date(2026, 5, 14, 9, 8, 7))).toBe("09:08");
});
