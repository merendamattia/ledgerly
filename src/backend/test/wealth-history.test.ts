import { expect, test } from "bun:test";
import { prisma } from "../src/core/db.ts";
import { computeInvestmentHistory } from "../src/services/investmentHistory.ts";
import { computeNetWorthHistory } from "../src/services/netWorthHistory.ts";

test("daily wealth carries forward prices and balances without counting broker cash twice", async () => {
  const userId = crypto.randomUUID();
  const first = new Date("2025-01-01");
  const second = new Date("2025-01-02");
  const third = new Date("2025-01-03");
  const { tickers } = await prisma.user.create({
    data: {
      id: userId, name: "History", email: `${userId}@example.com`,
      settings: { create: { baseCurrency: "EUR" } },
      cashAccounts: { create: [
        { name: "Bank", balance: 40, updatedAt: third, snapshots: { create: { date: first, balance: 30 } } },
        { name: "Broker", type: "BROKER", balance: 500, updatedAt: first },
        { name: "Credit", category: "CREDIT", balance: 10, updatedAt: second },
        { name: "Asset", category: "OTHER_ASSET", balance: 50, updatedAt: third },
      ] },
      debts: { create: { name: "Loan", amount: 5, updatedAt: second } },
      pensionFunds: { create: { name: "Fund", valuations: { create: { date: first, value: 15 } } } },
      tickers: { create: {
        name: "Index", symbol: "IDX", type: "ETF", provider: "manual", currency: "USD",
        prices: { create: [{ date: first, close: 10 }, { date: third, close: 16 }] },
      } },
    },
    select: { tickers: { select: { id: true } } },
  });
  try {
    const tickerId = tickers[0].id;
    await prisma.investmentTransaction.createMany({ data: [
      { userId, tickerId, date: first, side: "BUY", quantity: 3, price: 10, fee: 2 },
      { userId, tickerId, date: second, side: "SELL", quantity: 1, price: 12, fee: 2 },
    ] });
    const fx = async (currency: string) => currency === "USD" ? 0.5 : 1;
    const portfolio = await computeInvestmentHistory(userId, fx);
    expect(portfolio[1]).toEqual({ date: "2025-01-02", value: 10, invested: 11, netContributions: 9 });
    const history = await computeNetWorthHistory(userId, fx);
    expect(history.slice(0, 3).map((point) => point.totalValue)).toEqual([60, 60, 126]);
    expect(history[2]).toMatchObject({ cash: 40, credits: 10, otherAssets: 50, debts: 5, investments: 16, pension: 15 });
  } finally {
    await prisma.investmentTransaction.deleteMany({ where: { userId } });
    await prisma.user.delete({ where: { id: userId } });
  }
});
