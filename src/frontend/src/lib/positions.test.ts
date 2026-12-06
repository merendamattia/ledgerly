import { expect, test } from "bun:test";
import { sortPositions } from "./positions";

const row = (name: string, value: number, gain = 0, type = "ETF") =>
  ({ name, type, quantity: 1, avgCost: 1, price: 1, cost: value - gain, value, gain });
const rows = [row("Bitcoin", 10_027, 845, "CRYPTO"), row("BTP", 7_076, 75, "BOND"), row("MSCI World", 25_885, 2_857), row("Gold", 1_102, 1_102, "CRYPTO")];

test("positions default to weight, largest first", () => {
  expect(sortPositions(rows, { key: "weight", desc: true }).map((r) => r.name)).toEqual(["MSCI World", "Bitcoin", "BTP", "Gold"]);
});

test("a second click flips the order; text sorts A–Z with ties by name", () => {
  expect(sortPositions(rows, { key: "gain", desc: false }).map((r) => r.name)).toEqual(["BTP", "Bitcoin", "Gold", "MSCI World"]);
  expect(sortPositions(rows, { key: "type", desc: false }).map((r) => r.name)).toEqual(["BTP", "Bitcoin", "Gold", "MSCI World"]);
});

const position = (name: string, type: string, value: number) => ({
  name, type, value, quantity: 1, avgCost: 1, price: value, cost: 1, gain: value - 1,
});
const positions = [
  position("Zulu", "ETF", 5),
  position("Beta", "BOND", 20),
  position("Alpha", "ETF", 5),
];

test.each([
  ["name", false, ["Alpha", "Beta", "Zulu"]],
  ["name", true, ["Zulu", "Beta", "Alpha"]],
  ["type", true, ["Alpha", "Zulu", "Beta"]],
  ["weight", false, ["Alpha", "Zulu", "Beta"]],
  ["weight", true, ["Beta", "Alpha", "Zulu"]],
] as const)("sortPositions orders %s with desc=%s and breaks ties by ascending name", (key, desc, expected) => {
  expect(sortPositions(positions, { key, desc }).map((row) => row.name)).toEqual([...expected]);
});

test("the class column sorts by the label shown, not by its stored key", () => {
  const labels = { BOND: "Obbligazione", CRYPTO: "Criptovaluta", ETF: "ETF" };
  expect(sortPositions(rows, { key: "type", desc: false }, labels).map((r) => r.type)).toEqual(["CRYPTO", "CRYPTO", "ETF", "BOND"]);
});
