import { afterAll, beforeAll, expect, test } from "bun:test";
import { prisma } from "../src/core/db.ts";
import { transactionRepository } from "../src/repositories/transaction.ts";
import { listTransactionTags } from "../src/services/transactionTags.ts";
import { ensureTestUser, TEST_USER_ID } from "./fixtures.ts";

const suffix = Date.now();
const notes = [`#Rome first ${suffix}`, `#rome #Lisbon second ${suffix}`, `#Paris outside ${suffix}`];

beforeAll(async () => {
  await ensureTestUser();
  const dates = ["2024-07-01", "2024-07-02", "2024-09-01"];
  for (const [i, note] of notes.entries()) {
    await transactionRepository.create(TEST_USER_ID, {
      date: new Date(`${dates[i]}T00:00:00.000Z`),
      amount: 10,
      direction: "EXPENSE",
      note,
    });
  }
});

afterAll(async () => {
  await prisma.transaction.deleteMany({ where: { note: { in: notes } } });
});

test("listTransactionTags returns distinct tags of the period, newest first", async () => {
  const tags = await listTransactionTags(TEST_USER_ID, {
    from: new Date("2024-07-01T00:00:00.000Z"),
    to: new Date("2024-07-31T23:59:59.999Z"),
  });
  expect(tags.filter((tag) => ["rome", "lisbon", "paris"].includes(tag.toLowerCase()))).toEqual(["rome", "Lisbon"]);
});
