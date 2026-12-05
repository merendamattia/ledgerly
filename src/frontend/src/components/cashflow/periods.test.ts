import { expect, test } from "bun:test";
import { quartersSoFar, resolvePeriod } from "./periods";

test("resolves an arbitrary historical month and its comparison month", () => {
  expect(resolvePeriod("2023-02", new Date(2026, 7, 27))).toEqual({
    from: "2023-02-01",
    to: "2023-02-28",
    prevFrom: "2023-01-01",
    prevTo: "2023-01-31",
    label: "February 2023",
    prevLabel: "January 2023",
    kind: "month",
  });
});

test("resolves a quarter against the one before it, across the year boundary", () => {
  expect(resolvePeriod("q1", new Date(2026, 11, 5))).toEqual({
    from: "2026-01-01",
    to: "2026-03-31",
    prevFrom: "2025-10-01",
    prevTo: "2025-12-31",
    label: "Q1 2026",
    prevLabel: "Q4 2025",
    kind: "range",
  });
  expect(resolvePeriod("q3", new Date(2026, 11, 5))).toMatchObject({ from: "2026-07-01", to: "2026-09-30", prevLabel: "Q2 2026" });
});

test("offers the current year's quarters up to the one in progress", () => {
  expect(quartersSoFar(new Date(2026, 1, 10))).toEqual(["q1"]);
  expect(quartersSoFar(new Date(2026, 3, 1))).toEqual(["q1", "q2"]);
  expect(quartersSoFar(new Date(2026, 11, 31))).toEqual(["q1", "q2", "q3", "q4"]);
});
