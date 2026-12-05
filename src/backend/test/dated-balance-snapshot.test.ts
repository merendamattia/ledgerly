import { afterAll, beforeAll, expect, test } from "bun:test";
import { app } from "../src/api/app.ts";
import { auth } from "../src/core/auth.ts";
import { prisma } from "../src/core/db.ts";

// Editing an account or debt value records it as a snapshot on the chosen day
// (today by default); a back-dated value never overwrites the current one.

let userId: string;
let cookie: string;
const email = `dated-snapshot-${crypto.randomUUID()}@example.com`;
const password = "dated-snapshot-password-123";
const today = new Date().toISOString().slice(0, 10);
const past = "2025-01-15";

beforeAll(async () => {
  const { user } = await auth.api.createUser({
    body: { email, password, name: "Dated snapshot owner", role: "user" },
  });
  userId = user.id;
  await prisma.user.update({ where: { id: userId }, data: { mustChangePassword: false } });
  const response = await auth.handler(new Request("http://localhost:3001/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "192.0.2.82" },
    body: JSON.stringify({ email, password }),
  }));
  expect(response.status).toBe(200);
  cookie = response.headers.get("set-cookie")!.split(";", 1)[0];
});

afterAll(async () => {
  if (userId) await prisma.user.delete({ where: { id: userId } });
});

function send(method: "POST" | "PUT", path: string, body: unknown) {
  return app.request(path, {
    method,
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const day = (date: Date) => date.toISOString().slice(0, 10);

async function accountSnapshots(accountId: string) {
  const rows = await prisma.cashSnapshot.findMany({ where: { cashAccountId: accountId }, orderBy: { date: "asc" } });
  return rows.map((s) => ({ date: day(s.date), balance: Number(s.balance) }));
}

async function debtSnapshots(debtId: string) {
  const rows = await prisma.debtSnapshot.findMany({ where: { debtId }, orderBy: { date: "asc" } });
  return rows.map((s) => ({ date: day(s.date), amount: Number(s.amount) }));
}

test("account: create and edit snapshot today by default, back-dated edits keep the current balance", async () => {
  const created = await send("POST", "/api/accounts", { name: "Conto", currency: "EUR", balance: 100 });
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: string };
  expect(await accountSnapshots(id)).toEqual([{ date: today, balance: 100 }]);

  // Same day: the edit replaces today's snapshot instead of adding one.
  expect((await send("PUT", `/api/accounts/${id}`, { balance: 250 })).status).toBe(200);
  expect(await accountSnapshots(id)).toEqual([{ date: today, balance: 250 }]);

  // Back-dated: adds that day's snapshot, the balance stays on the newest one.
  const backdated = await send("PUT", `/api/accounts/${id}`, { balance: 80, snapshotDate: past });
  expect(backdated.status).toBe(200);
  expect(await accountSnapshots(id)).toEqual([
    { date: past, balance: 80 },
    { date: today, balance: 250 },
  ]);
  const account = await prisma.cashAccount.findUniqueOrThrow({ where: { id } });
  expect(Number(account.balance)).toBe(250);

  // A rename alone records nothing new.
  expect((await send("PUT", `/api/accounts/${id}`, { name: "Conto corrente" })).status).toBe(200);
  expect(await accountSnapshots(id)).toHaveLength(2);
});

test("account: the opening balance can be dated in the past", async () => {
  const created = await send("POST", "/api/accounts", { name: "Vecchio", currency: "USD", balance: 40, snapshotDate: past });
  const { id } = (await created.json()) as { id: string };
  expect(await accountSnapshots(id)).toEqual([{ date: past, balance: 40 }]);
});

test("a snapshot date in the future is refused", async () => {
  const created = await send("POST", "/api/accounts", { name: "Futuro", currency: "EUR", balance: 1 });
  const { id } = (await created.json()) as { id: string };
  const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  expect((await send("PUT", `/api/accounts/${id}`, { balance: 2, snapshotDate: future })).status).toBe(400);
  expect(await accountSnapshots(id)).toEqual([{ date: today, balance: 1 }]);
});

test("debt: amount edits are snapshotted on their day and an edit keeps the debt type", async () => {
  const created = await send("POST", "/api/debts", { name: "Mutuo", type: "MORTGAGE", currency: "EUR", amount: 1000 });
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: string };
  expect(await debtSnapshots(id)).toEqual([{ date: today, amount: 1000 }]);

  expect((await send("PUT", `/api/debts/${id}`, { amount: 900 })).status).toBe(200);
  expect((await send("PUT", `/api/debts/${id}`, { amount: 1200, snapshotDate: past })).status).toBe(200);
  expect(await debtSnapshots(id)).toEqual([
    { date: past, amount: 1200 },
    { date: today, amount: 900 },
  ]);
  const debt = await prisma.debt.findUniqueOrThrow({ where: { id } });
  expect(Number(debt.amount)).toBe(900);
  expect(debt.type).toBe("MORTGAGE");
});
