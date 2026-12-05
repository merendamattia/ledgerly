import { afterAll, expect, test } from "bun:test";
import { app } from "../src/api/app.ts";
import { auth } from "../src/core/auth.ts";
import { prisma } from "../src/core/db.ts";
import { provisionUser } from "../src/services/userProvisioning.ts";

const suffix = `${Date.now()}-${process.pid}`;
const password = "integration-password-123";
const createdUserIds: string[] = [];
let signIns = 0;

async function signIn(email: string): Promise<string> {
  const response = await auth.handler(
    new Request("http://localhost:3001/api/auth/sign-in/email", {
      method: "POST",
      // One address per sign-in, so Better Auth's per-IP limit never couples tests.
      headers: { "content-type": "application/json", "x-forwarded-for": `192.0.2.${++signIns}` },
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(response.status).toBe(200);
  const setCookie = response.headers.get("set-cookie");
  if (!setCookie) throw new Error("Better Auth did not return a session cookie");
  return setCookie.split(";", 1)[0];
}

async function request(path: string, init: RequestInit, cookie: string) {
  const headers = new Headers(init.headers);
  headers.set("cookie", cookie);
  return app.fetch(new Request(`http://localhost${path}`, { ...init, headers }));
}

/** A fresh, signed-in user owned by one test. */
async function newUser(role: "admin" | "user" = "user") {
  const email = `integration-token-${createdUserIds.length}-${suffix}@example.com`;
  const { user } = await auth.api.createUser({ body: { email, password, name: "Integration User", role } });
  createdUserIds.push(user.id);
  await prisma.user.update({ where: { id: user.id }, data: { role, mustChangePassword: false } });
  await provisionUser(user.id);
  return { id: user.id, cookie: await signIn(email) };
}

async function newToken(cookie: string): Promise<string> {
  const response = await request("/api/integrations/token", { method: "POST" }, cookie);
  expect(response.status).toBe(201);
  return ((await response.json()) as { token: string }).token;
}

function postWallet(token: string, body: unknown, rawBody?: string) {
  return request(
    "/api/integrations/transactions",
    {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: rawBody ?? JSON.stringify(body),
    },
    "",
  );
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
});

test("a user can generate a token and queue raw Wallet data idempotently", async () => {
  const owner = await newUser("admin");
  const generated = await request("/api/integrations/token", { method: "POST" }, owner.cookie);
  expect(generated.status).toBe(201);
  const generatedBody = (await generated.json()) as {
    token: string;
    metadata: { prefix: string; suffix: string; createdAt: string };
  };
  expect(generatedBody.token).toMatch(/^ledgerly_[A-Za-z0-9_-]+$/);
  expect(generatedBody.metadata.prefix).toBe(generatedBody.token.slice(0, 10));
  expect(generatedBody.metadata.suffix).toBe(generatedBody.token.slice(-4));

  const duplicate = await request("/api/integrations/token", { method: "POST" }, owner.cookie);
  expect(duplicate.status).toBe(409);

  const status = await request("/api/integrations/token", {}, owner.cookie);
  expect(status.status).toBe(200);
  const statusBody = (await status.json()) as { token: Record<string, unknown> };
  expect(statusBody.token).not.toHaveProperty("token");
  expect(statusBody.token.prefix).toBe(generatedBody.metadata.prefix);

  const transactionResponse = await postWallet(generatedBody.token, {
    merchant: "Test merchant",
    amount: "€12.50",
    transactionDate: "1 September 2026",
  });
  expect(transactionResponse.status).toBe(202);
  const queued = (await transactionResponse.json()) as { id: string; status: string; duplicate: boolean };
  expect(queued.status).toBe("QUEUED");
  expect(queued.duplicate).toBe(false);
  const importRow = await prisma.appleWalletImport.findUniqueOrThrow({ where: { id: queued.id } });
  expect(importRow.userId).toBe(owner.id);
  expect(importRow.rawPayload).toEqual({
    merchant: "Test merchant",
    amount: "€12.50",
    transactionDate: "1 September 2026",
  });

  const retry = await postWallet(generatedBody.token, {
    transactionDate: "1 September 2026",
    amount: "€12.50",
    merchant: "Test merchant",
  });
  expect(retry.status).toBe(202);
  expect((await retry.json()) as { id: string; duplicate: boolean }).toEqual(
    expect.objectContaining({ id: queued.id, duplicate: true }),
  );
});

test("admin and normal-user tokens accept the same Wallet payload for their own owners", async () => {
  const admin = await newUser("admin");
  const user = await newUser("user");
  expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).role).toBe("admin");
  expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe("user");

  const payload = {
    merchant: "Role parity merchant",
    amount: "€12.50",
    transactionDate: "1 September 2026",
  };
  const requests = await Promise.all([
    postWallet(await newToken(admin.cookie), payload),
    postWallet(await newToken(user.cookie), payload),
  ]);

  expect(requests.map((response) => response.status)).toEqual([202, 202]);
  const queuedIds = await Promise.all(
    requests.map(async (response) => ((await response.json()) as { id: string; status: string }).id),
  );
  const rows = await prisma.appleWalletImport.findMany({ where: { id: { in: queuedIds } } });
  expect(rows).toHaveLength(2);
  expect(new Set(rows.map((row) => row.userId))).toEqual(new Set([admin.id, user.id]));
});

test("integration failures expose a request id and a redacted diagnostic category", async () => {
  const token = await newToken((await newUser()).cookie);
  const response = await postWallet(token, ["not a Wallet object"]);
  const requestId = response.headers.get("x-request-id");
  const body = await response.json();

  expect(response.status).toBe(400);
  expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
  expect(body).toEqual({
    error: "Invalid Wallet payload",
    code: "INTEGRATION_PAYLOAD_INVALID",
    requestId,
  });
  expect(JSON.stringify(body)).not.toContain(token);
});

test("malformed JSON exposes a correlated payload diagnostic without secrets", async () => {
  const token = await newToken((await newUser()).cookie);
  const response = await postWallet(token, undefined, '{"merchant":');
  const requestId = response.headers.get("x-request-id");
  const body = await response.json();

  expect(response.status).toBe(400);
  expect(body).toEqual({
    error: "Invalid Wallet payload",
    code: "INTEGRATION_PAYLOAD_INVALID",
    requestId,
  });
  expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
  expect(JSON.stringify(body)).not.toContain(token);
});

test("accepts the full bearer value copied into the shared Shortcut prompt", async () => {
  const user = await newUser();
  const response = await postWallet(`Bearer ${await newToken(user.cookie)}`, {
    merchant: "Doubled bearer merchant",
    amount: "€4.20",
  });

  expect(response.status).toBe(202);
  const queued = (await response.json()) as { id: string };
  expect((await prisma.appleWalletImport.findUniqueOrThrow({ where: { id: queued.id } })).userId).toBe(user.id);
});

test("missing, malformed and unknown tokens are rejected without widening session routes", async () => {
  const owner = await newUser();
  const token = await newToken(owner.cookie);
  const cases = [
    {},
    { authorization: "Basic not-a-bearer-token" },
    { authorization: "Bearer malformed" },
    { authorization: "Bearer Bearer malformed" },
    { authorization: "Bearer ledgerly_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
  ];

  for (const headers of cases) {
    const response = await request(
      "/api/integrations/transactions",
      {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({
          merchant: "Rejected merchant",
        }),
      },
      "",
    );
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: string; code: string; requestId: string };
    expect(body).toMatchObject({ error: "Unauthorized", code: "INTEGRATION_AUTHENTICATION_FAILED" });
    expect(body.requestId).toMatch(/^[0-9a-f-]{36}$/);
  }

  const sessionRoute = await request("/api/expenses", { headers: { authorization: `Bearer ${token}` } }, "");
  expect(sessionRoute.status).toBe(401);
  const tokenManagement = await request(
    "/api/integrations/token",
    { headers: { authorization: `Bearer ${token}` } },
    "",
  );
  expect(tokenManagement.status).toBe(401);
  expect(await prisma.appleWalletImport.count({ where: { userId: owner.id } })).toBe(0);
});

test("raw owner-like fields cannot change the token-derived owner", async () => {
  const owner = await newUser();
  const other = await newUser();
  const response = await postWallet(await newToken(owner.cookie), { merchant: "Owner boundary", userId: other.id });
  expect(response.status).toBe(202);
  const body = (await response.json()) as { id: string };
  expect((await prisma.appleWalletImport.findUniqueOrThrow({ where: { id: body.id } })).userId).toBe(owner.id);
  expect(await prisma.appleWalletImport.count({ where: { userId: other.id } })).toBe(0);
});

test("rotation invalidates the previous token immediately and keeps only a verifier", async () => {
  const owner = await newUser();
  const generated = await request("/api/integrations/token", { method: "POST" }, owner.cookie);
  const { token, metadata } = (await generated.json()) as { token: string; metadata: { createdAt: string } };

  const rotated = await request("/api/integrations/token/rotate", { method: "POST" }, owner.cookie);
  expect(rotated.status).toBe(200);
  const rotatedBody = (await rotated.json()) as { token: string };
  expect(rotatedBody.token).not.toBe(token);
  const rotatedMetadata = await request("/api/integrations/token", {}, owner.cookie);
  expect(rotatedMetadata.status).toBe(200);
  const rotatedMetadataBody = (await rotatedMetadata.json()) as { token: { createdAt: string } };
  expect(new Date(rotatedMetadataBody.token.createdAt).getTime()).toBeGreaterThanOrEqual(
    new Date(metadata.createdAt).getTime(),
  );

  expect((await postWallet(token, { merchant: "Old token" })).status).toBe(401);
  expect((await postWallet(rotatedBody.token, { merchant: "New token" })).status).toBe(202);

  const stored = await prisma.personalApiToken.findUnique({ where: { userId: owner.id } });
  expect(stored?.tokenHash).toHaveLength(64);
  expect(stored?.tokenHash).not.toBe(rotatedBody.token);
});

test("revocation removes the token and blocks further transaction writes", async () => {
  const owner = await newUser();
  const token = await newToken(owner.cookie);
  const revoked = await request("/api/integrations/token", { method: "DELETE" }, owner.cookie);
  expect(revoked.status).toBe(200);

  expect((await postWallet(token, { merchant: "Revoked token" })).status).toBe(401);

  const status = await request("/api/integrations/token", {}, owner.cookie);
  expect(status.status).toBe(200);
  expect((await status.json()) as { token: unknown }).toEqual({ token: null });
  expect(
    await prisma.appleWalletImport.findFirst({
      where: { userId: owner.id, rawPayload: { equals: { merchant: "Revoked token" } } },
    }),
  ).toBeNull();
});
