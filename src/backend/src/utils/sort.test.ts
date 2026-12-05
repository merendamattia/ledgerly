import { expect, test } from "bun:test";
import { sortByText } from "./sort.ts";

test("sortByText orders case/accent-insensitively and numerically", () => {
  const names = ["revolut", "Zeta", "Conto 10", "Amex", "Èlite", "conto 2", "banca"];
  expect(sortByText(names, (n) => n)).toEqual([
    "Amex",
    "banca",
    "conto 2",
    "Conto 10",
    "Èlite",
    "revolut",
    "Zeta",
  ]);
});
