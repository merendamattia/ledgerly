import { expect, test } from "bun:test";
import { stripTags } from "./tags";

test("stripTags keeps the words of a note and drops its #tags", () => {
  expect(stripTags("pranzo trasferta milano #lavoro")).toBe("pranzo trasferta milano");
  expect(stripTags("#a treno #b per milano")).toBe("treno per milano");
  expect(stripTags("#only")).toBe("");
  expect(stripTags(null)).toBe("");
});

test("stripTags returns an empty note when it contains multiple tags and whitespace", () => {
  expect(stripTags("  #viaggio_2026\t#caffè-roma  ")).toBe("");
});

test("stripTags keeps sentence punctuation attached after removing a tag", () => {
  expect(stripTags("#work Lunch #client, then coffee! #travel")).toBe("Lunch, then coffee!");
});

test("stripTags leaves a note without tags as it was written", () => {
  expect(stripTags("cena con amici :)")).toBe("cena con amici :)");
});
