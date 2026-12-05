import { afterAll, beforeAll, expect, test } from "bun:test";
import { app } from "../src/api/app.ts";
import { auth } from "../src/core/auth.ts";
import { prisma } from "../src/core/db.ts";
import { redis } from "../src/core/redis.ts";
import { bumpCacheGeneration } from "../src/core/responseCache.ts";
import { provisionUser } from "../src/services/userProvisioning.ts";

const suffix = `${Date.now()}-${process.pid}`;
const password = "response-cache-password-123";
const ownerEmail = `cache-owner-${suffix}@example.com`;
const otherEmail = `cache-other-${suffix}@example.com`;
let ownerId = "";
let otherId = "";
let ownerCookie = "";
let otherCookie = "";

async function signIn(email: string) {
  const response = await auth.handler(
    new Request("http://localhost:3001/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),
  );
  const cookie = response.headers.get("set-cookie");
  if (!cookie) throw new Error("Better Auth did not return a session cookie");
  return cookie.split(";", 1)[0];
}

function request(path: string, cookie: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("cookie", cookie);
  return app.fetch(new Request(`http://localhost${path}`, { ...init, headers }));
}

async function accountNames(cookie: string) {
  const response = await request("/api/accounts", cookie);
  expect(response.status).toBe(200);
  const accounts = (await response.json()) as { name: string }[];
  return { cache: response.headers.get("X-Cache"), names: accounts.map((a) => a.name) };
}

beforeAll(async () => {
  const owner = await auth.api.createUser({ body: { email: ownerEmail, password, name: "Cache Owner" } });
  const other = await auth.api.createUser({ body: { email: otherEmail, password, name: "Cache Other" } });
  ownerId = owner.user.id;
  otherId = other.user.id;
  await prisma.user.updateMany({ where: { id: { in: [ownerId, otherId] } }, data: { mustChangePassword: false } });
  await provisionUser(ownerId);
  await provisionUser(otherId);
  ownerCookie = await signIn(ownerEmail);
  otherCookie = await signIn(otherEmail);
  // Every case reads this row, so none depends on another case's writes.
  await prisma.cashAccount.create({ data: { userId: ownerId, name: "Owner seed", currency: "EUR" } });
  await bumpCacheGeneration();
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [ownerId, otherId] } } });
});

test("a repeated GET is served from Redis until a write bumps the generation", async () => {
  await bumpCacheGeneration();
  expect((await accountNames(ownerCookie)).cache).toBe("MISS");
  expect((await accountNames(ownerCookie)).cache).toBe("HIT");

  const created = await request("/api/accounts", ownerCookie, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Via API", currency: "EUR" }),
  });
  expect(created.status).toBeLessThan(300);

  const fresh = await accountNames(ownerCookie);
  expect(fresh.cache).toBe("MISS");
  expect(fresh.names).toContain("Via API");
});

test("a Prisma write outside the API (worker, cron, script) also invalidates", async () => {
  await accountNames(ownerCookie);
  expect((await accountNames(ownerCookie)).cache).toBe("HIT");

  await prisma.cashAccount.create({ data: { userId: ownerId, name: "Out of band", currency: "EUR" } });
  // The bump is fire-and-forget after the write: poll until the read misses (max ~2 s).
  let fresh = await accountNames(ownerCookie);
  for (let i = 0; i < 40 && fresh.cache === "HIT"; i++) {
    await Bun.sleep(50);
    fresh = await accountNames(ownerCookie);
  }
  expect(fresh.cache).toBe("MISS");
  expect(fresh.names).toContain("Out of band");
});

test("a read during an open transaction cannot keep pre-commit rows cached after COMMIT", async () => {
  await accountNames(ownerCookie);
  expect((await accountNames(ownerCookie)).cache).toBe("HIT");

  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let written!: () => void;
  const insideTx = new Promise<void>((resolve) => (written = resolve));
  const transaction = prisma.$transaction(async (tx) => {
    await tx.cashAccount.create({ data: { userId: ownerId, name: "Committed later", currency: "EUR" } });
    written();
    await gate;
  });

  await insideTx;
  // The write already bumped the generation, so this read misses and caches the pre-commit rows.
  await Bun.sleep(50);
  const during = await accountNames(ownerCookie);
  expect(during.names).not.toContain("Committed later");

  release();
  await transaction;
  const after = await accountNames(ownerCookie);
  expect(after.names).toContain("Committed later");
});

test("reads through Prisma keep a warm entry", async () => {
  await accountNames(ownerCookie);
  expect((await accountNames(ownerCookie)).cache).toBe("HIT");
  await prisma.cashAccount.findMany({ where: { userId: ownerId } });
  await prisma.settings.upsert({ where: { userId: ownerId }, update: {}, create: { userId: ownerId } });
  await prisma.$queryRaw`SELECT 1`;
  await Bun.sleep(50);
  expect((await accountNames(ownerCookie)).cache).toBe("HIT");
});

test("entries are per user", async () => {
  await bumpCacheGeneration();
  await accountNames(ownerCookie);
  expect((await accountNames(ownerCookie)).cache).toBe("HIT");
  const other = await accountNames(otherCookie);
  expect(other.cache).toBe("MISS");
  expect(other.names).not.toContain("Owner seed");
});

test("a malformed entry is a miss, not an error", async () => {
  await accountNames(ownerCookie);
  const keys = await redis.keys(`ledgerly:*:resp:*:${ownerId}:*`);
  expect(keys.length).toBeGreaterThan(0);
  await Promise.all(keys.map((key) => redis.set(key, "{not json", "EX", 60)));
  const result = await accountNames(ownerCookie);
  expect(result.cache).toBe("MISS");
  expect(result.names).toContain("Owner seed");
});

test("live job state is never cached", async () => {
  const response = await request("/api/analysis", ownerCookie);
  expect(response.headers.get("X-Cache")).toBeNull();
});

test("reads and writes keep working while Redis is down", async () => {
  // Warm first, so a hit would be possible if the cache were still reachable.
  await accountNames(ownerCookie);
  expect((await accountNames(ownerCookie)).cache).toBe("HIT");
  redis.disconnect();
  try {
    const started = performance.now();
    const result = await accountNames(ownerCookie);
    expect(result.cache).toBe("MISS");
    expect(result.names).toContain("Owner seed");
    const created = await request("/api/accounts", ownerCookie, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Offline write", currency: "EUR" }),
    });
    expect(created.status).toBeLessThan(300);
    expect(performance.now() - started).toBeLessThan(2_000);
  } finally {
    await redis.connect();
  }
  expect((await accountNames(ownerCookie)).names).toContain("Offline write");
});
