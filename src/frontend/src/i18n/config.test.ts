import { expect, test } from "bun:test";
import { DEFAULT_LOCALE, getMessages, isLocale } from "./config";

test("English and Italian resolve messages with English fallback", () => {
  expect(DEFAULT_LOCALE).toBe("en");
  expect(getMessages("en").common.save).toBe("Save");
  expect(getMessages("it").common.save).toBe("Salva");
  expect(getMessages("it").common.appName).toBe("Ledgerly");
});

test("only registered locales are accepted", () => {
  expect(isLocale("en")).toBe(true);
  expect(isLocale("it")).toBe(true);
  expect(isLocale("fr")).toBe(false);
});

test("Activity insights copy is available in both catalogs", () => {
  expect(getMessages("en").transactionsPage.activityInsights).toBe("Activity insights");
  expect(getMessages("en").transactionsPage.incomeByCategory).toBe("Income by category");
  expect(getMessages("it").transactionsPage.activityInsights).toBe("Analisi attività");
  expect(getMessages("it").transactionsPage.incomeByCategory).toBe("Entrate per categoria");
});

test("the MCP, MCP logs and OAuth consent catalogs have the same keys in English and Italian", async () => {
  // Raw catalogs: getMessages("it") would hide a missing key behind the English fallback.
  const en = (await import("./messages/en.json")).default as Record<string, unknown>;
  const it = (await import("./messages/it.json")).default as Record<string, unknown>;
  const leaves = (value: unknown, prefix = ""): string[] =>
    value && typeof value === "object"
      ? Object.entries(value).flatMap(([key, child]) => leaves(child, `${prefix}${key}.`))
      : [prefix.slice(0, -1)];
  for (const namespace of ["mcp", "mcpLogs", "oauthConsent"]) {
    expect(leaves(it[namespace]).sort()).toEqual(leaves(en[namespace]).sort());
  }
});
