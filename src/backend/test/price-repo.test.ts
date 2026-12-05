import { test, expect, beforeAll, afterAll } from "bun:test";
import { prisma } from "../src/core/db.ts";
import { priceRepository } from "../src/repositories/price.ts";
import { ensureTestUser, TEST_USER_ID } from "./fixtures.ts";

// Integration test (requires Postgres). Verifies the backfill insert is
// idempotent thanks to the unique provider/symbol/date constraint.
const stamp = Date.now();
const symbols: string[] = [];
let tickerId: string;
const bars = [
  { date: new Date("2024-01-01"), close: 100 },
  { date: new Date("2024-01-02"), close: 101 },
];

async function newTicker(): Promise<string> {
  const symbol = `TEST.IDEM.${stamp}.${symbols.length}`;
  symbols.push(symbol);
  const ticker = await prisma.ticker.create({
    data: { userId: TEST_USER_ID, symbol, name: "Idempotency Test", type: "ETF", currency: "EUR", provider: "yahoo" },
  });
  return ticker.id;
}

// The read tests share one seeded ticker; the insert test owns its own.
beforeAll(async () => {
  await ensureTestUser();
  tickerId = await newTicker();
  await priceRepository.bulkInsert(tickerId, bars);
});

afterAll(async () => {
  await prisma.ticker.deleteMany({ where: { symbol: { in: symbols } } });
  await prisma.providerPriceHistory.deleteMany({ where: { provider: "yahoo", symbol: { in: symbols } } });
});

test("bulkInsert inserts new bars and skips duplicates", async () => {
  const tickerId = await newTicker();
  const first = await priceRepository.bulkInsert(tickerId, bars);
  expect(first).toBe(2);

  const second = await priceRepository.bulkInsert(tickerId, bars);
  expect(second).toBe(0);

  expect(await priceRepository.count(tickerId)).toBe(2);
});

test("countByTickerIds returns stored price counts in one aggregate", async () => {
  const counts = await priceRepository.countByTickerIds([tickerId, "missing"]);

  expect(counts.get(tickerId)).toBe(2);
  expect(counts.get("missing")).toBeUndefined();
});

test("latestByTickerIds returns the newest close for each ticker", async () => {
  const latest = await priceRepository.latestByTickerIds([tickerId, "missing"]);

  expect(Number(latest.get(tickerId)?.close)).toBe(101);
  expect(latest.get(tickerId)?.date.toISOString().slice(0, 10)).toBe("2024-01-02");
  expect(latest.get("missing")).toBeUndefined();
});
