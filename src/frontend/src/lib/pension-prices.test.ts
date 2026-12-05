import { expect, test } from "bun:test";
import { parseUnitPrices } from "./pension-prices";

test("parses the Fon.Te. year table copied from the site", () => {
  const pasted = "Periodo\nDinamico 60%azio / 40% obblig\nOttobre\n26,659\nSettembre\n26,576\nFebbraio\n26,112";
  expect(parseUnitPrices(pasted, 2026)).toEqual([
    { date: "2026-02-28", price: 26.112 },
    { date: "2026-09-30", price: 26.576 },
    { date: "2026-10-31", price: 26.659 },
  ]);
});

test("parses dated lines and English month names", () => {
  expect(parseUnitPrices("31/12/2025 25,472\n2026-01-31;25.558\nMarch 25.022", 2026)).toEqual([
    { date: "2025-12-31", price: 25.472 },
    { date: "2026-01-31", price: 25.558 },
    { date: "2026-03-31", price: 25.022 },
  ]);
  expect(parseUnitPrices("nothing useful here", 2026)).toEqual([]);
});
