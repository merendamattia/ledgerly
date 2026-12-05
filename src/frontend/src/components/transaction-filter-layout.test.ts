import { expect, test } from "bun:test";
import { TRANSACTION_DATE_INPUT_CLASS } from "./transaction-filter-layout";

test("keeps transaction date inputs at 16px on mobile", () => {
  expect(TRANSACTION_DATE_INPUT_CLASS).toContain("text-base");
  expect(TRANSACTION_DATE_INPUT_CLASS).not.toContain("text-sm");
});
