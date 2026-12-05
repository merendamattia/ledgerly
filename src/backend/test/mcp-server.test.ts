import { afterAll, expect, test } from "bun:test";
import { app } from "../src/api/app.ts";
import { allows, MCP_TOOLS } from "../src/api/mcp/tools.ts";
import { auth } from "../src/core/auth.ts";
import { prisma } from "../src/core/db.ts";
import { provisionUser } from "../src/services/userProvisioning.ts";

const suffix = `${Date.now()}-${process.pid}`;
const password = "mcp-password-123";
const createdUserIds: string[] = [];
let signIns = 0;

async function signIn(email: string): Promise<string> {
  const response = await auth.handler(
    new Request("http://localhost:3001/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${++signIns}` },
      body: JSON.stringify({ email, password }),
    }),
  );
  expect(response.status).toBe(200);
  return response.headers.get("set-cookie")!.split(";", 1)[0];
}

function request(path: string, init: RequestInit, cookie = "") {
  const headers = new Headers(init.headers);
  if (cookie) headers.set("cookie", cookie);
  return app.fetch(new Request(`http://localhost${path}`, { ...init, headers }));
}

async function newUser(mcpEnabled = true) {
  const email = `mcp-${createdUserIds.length}-${suffix}@example.com`;
  const { user } = await auth.api.createUser({ body: { email, password, name: "MCP User", role: "user" } });
  createdUserIds.push(user.id);
  await prisma.user.update({ where: { id: user.id }, data: { mustChangePassword: false } });
  await provisionUser(user.id);
  const cookie = await signIn(email);
  const json = { "content-type": "application/json" };
  const settings = await request("/api/settings", { method: "PUT", headers: json, body: JSON.stringify({ mcpEnabled }) }, cookie);
  expect(settings.status).toBe(200);
  return { id: user.id, cookie };
}

async function newToken(cookie: string, scopes: string[], expiresInDays = 7) {
  const response = await request(
    "/api/mcp/tokens",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "test", scopes, expiresInDays }) },
    cookie,
  );
  expect(response.status).toBe(201);
  return (await response.json()) as { token: string; metadata: { id: string; prefix: string; expiresAt: string } };
}

let rpcId = 0;
async function mcp(token: string, method: string, params: Record<string, unknown> = {}) {
  const response = await request("/api/mcp", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  return { status: response.status, body: response.status === 200 ? ((await response.json()) as any) : null };
}

const toolNames = async (token: string) =>
  ((await mcp(token, "tools/list")).body.result.tools as { name: string }[]).map((t) => t.name);

const call = (token: string, name: string, args: Record<string, unknown>) => mcp(token, "tools/call", { name, arguments: args });

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
});

test("scopes: write includes read, delete needs write plus the delete flag", () => {
  const read = { area: "activity", level: "read" } as const;
  const write = { area: "activity", level: "write" } as const;
  const del = { area: "activity", level: "delete" } as const;
  expect(allows(["activity:read"], read)).toBe(true);
  expect(allows(["activity:read"], write)).toBe(false);
  expect(allows(["activity:write"], read)).toBe(true);
  expect(allows(["activity:write"], del)).toBe(false);
  expect(allows(["activity:read", "delete"], del)).toBe(false);
  expect(allows(["activity:write", "delete"], del)).toBe(true);
  expect(allows(["wealth:write", "delete"], del)).toBe(false);
  // Tool names are unique: a duplicate would shadow another tool.
  expect(new Set(MCP_TOOLS.map((t) => t.name)).size).toBe(MCP_TOOLS.length);
});

test("a full-access token lists every tool with a valid input schema", async () => {
  const owner = await newUser();
  const { token } = await newToken(owner.cookie, ["activity:write", "wealth:write", "insights:write", "delete"]);
  const list = await mcp(token, "tools/list");
  const tools = list.body.result.tools as { name: string; inputSchema: { type: string }; annotations: object }[];
  expect(tools.length).toBe(MCP_TOOLS.length);
  for (const tool of tools) expect(tool.inputSchema.type).toBe("object");
  const onlyDelete = await request(
    "/api/mcp/tokens",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "x", scopes: ["delete"], expiresInDays: 7 }) },
    owner.cookie,
  );
  expect(onlyDelete.status).toBe(400);
});

test("only the secret's hash is stored and the list never returns the secret", async () => {
  const owner = await newUser();
  const { token, metadata } = await newToken(owner.cookie, ["activity:read"], 30);
  expect(token).toMatch(/^ledgerly_mcp_[A-Za-z0-9_-]{43}$/);
  const stored = await prisma.mcpToken.findUniqueOrThrow({ where: { id: metadata.id } });
  expect(stored.tokenHash).not.toContain(token.slice(13));
  expect(JSON.stringify(stored)).not.toContain(token);
  const days = (new Date(metadata.expiresAt).getTime() - stored.createdAt.getTime()) / 86_400_000;
  expect(Math.round(days)).toBe(30);
  const list = await request("/api/mcp/tokens", {}, owner.cookie);
  expect(await list.text()).not.toContain(token);
});

test("a read token lists only read tools of its area and cannot write", async () => {
  const owner = await newUser();
  const { token } = await newToken(owner.cookie, ["activity:read"]);
  const names = await toolNames(token);
  expect(names).toContain("list_transactions");
  expect(names).not.toContain("create_transaction");
  expect(names).not.toContain("list_accounts");
  const denied = await call(token, "create_transaction", { data: { date: "2026-12-01", amount: 5, direction: "EXPENSE" } });
  expect(denied.body.error ?? denied.body.result?.isError).toBeTruthy();
  expect(await prisma.transaction.count({ where: { userId: owner.id } })).toBe(0);
});

test("write tools go through the API: validation, owner scoping, delete flag", async () => {
  const owner = await newUser();
  const other = await newUser();
  const { token } = await newToken(owner.cookie, ["activity:write"]);

  const invalid = await call(token, "create_transaction", { data: { date: "2026-12-01", amount: -5, direction: "EXPENSE" } });
  expect(invalid.body.result?.isError ?? Boolean(invalid.body.error)).toBe(true);

  const created = await call(token, "create_transaction", {
    data: { date: "2026-12-01", amount: 12.5, direction: "EXPENSE", note: "mcp lunch" },
  });
  expect(created.body.result.isError).toBeUndefined();
  const id = (JSON.parse(created.body.result.content[0].text) as { id: string }).id;
  const row = await prisma.transaction.findUniqueOrThrow({ where: { id } });
  expect(row.userId).toBe(owner.id);

  const listed = await call(token, "list_transactions", { search: "mcp lunch" });
  expect(listed.body.result.content[0].text).toContain(id);

  // Another user's token never sees or edits the owner's rows.
  const otherToken = (await newToken(other.cookie, ["activity:write", "delete"])).token;
  const foreign = await call(otherToken, "get_transaction", { id });
  expect(foreign.body.result.isError).toBe(true);
  const foreignDelete = await call(otherToken, "delete_transaction", { id });
  expect(foreignDelete.body.result.isError).toBe(true);

  // Without the delete flag the delete tool doesn't exist for this token.
  expect(await toolNames(token)).not.toContain("delete_transaction");
  const { token: deleter } = await newToken(owner.cookie, ["activity:write", "delete"]);
  const deleted = await call(deleter, "delete_transaction", { id });
  expect(deleted.body.result.isError).toBeUndefined();
  expect(await prisma.transaction.findUnique({ where: { id } })).toBeNull();
});

test("disabled switch, expiry, rotation and revocation all lock the token out", async () => {
  const owner = await newUser(false);
  const { token, metadata } = await newToken(owner.cookie, ["insights:read"]);
  expect((await mcp(token, "tools/list")).status).toBe(403);

  const json = { "content-type": "application/json" };
  await request("/api/settings", { method: "PUT", headers: json, body: JSON.stringify({ mcpEnabled: true }) }, owner.cookie);
  expect((await mcp(token, "tools/list")).status).toBe(200);
  expect((await mcp("ledgerly_mcp_" + "x".repeat(43), "tools/list")).status).toBe(401);

  const rotated = await request(`/api/mcp/tokens/${metadata.id}/rotate`, { method: "POST" }, owner.cookie);
  const { token: fresh } = (await rotated.json()) as { token: string };
  expect((await mcp(token, "tools/list")).status).toBe(401);
  expect((await mcp(fresh, "tools/list")).status).toBe(200);

  await prisma.mcpToken.update({ where: { id: metadata.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  expect((await mcp(fresh, "tools/list")).status).toBe(401);
  await prisma.mcpToken.update({ where: { id: metadata.id }, data: { expiresAt: new Date(Date.now() + 86_400_000) } });

  // Another user can't touch the token; its owner can revoke it.
  const other = await newUser();
  expect((await request(`/api/mcp/tokens/${metadata.id}`, { method: "DELETE" }, other.cookie)).status).toBe(404);
  expect((await request(`/api/mcp/tokens/${metadata.id}`, { method: "DELETE" }, owner.cookie)).status).toBe(200);
  expect((await mcp(fresh, "tools/list")).status).toBe(401);
});

test("an internal principal can't be claimed from outside", async () => {
  // No session, no token: the API stays closed whatever the request carries.
  const response = await request("/api/expenses", { headers: { authorization: "Bearer ledgerly_mcp_" + "a".repeat(43) } });
  expect(response.status).toBe(401);
});

test("every MCP message is audited with client, network and outcome; logs are owner-scoped", async () => {
  const owner = await newUser();
  const { token, metadata } = await newToken(owner.cookie, ["activity:read"]);
  const headers = {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "user-agent": "audit-test/1.0",
    "x-forwarded-for": "203.0.113.7",
  };
  const post = (body: unknown) => request("/api/mcp", { method: "POST", headers, body: JSON.stringify(body) });
  await post({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "audit-client", version: "9.9" } },
  });
  await post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_transactions", arguments: { limit: 1 } } });
  await post({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "create_transaction", arguments: { data: {} } } });

  const logs = await request("/api/mcp/logs", {}, owner.cookie);
  const { items, total } = (await logs.json()) as { items: Record<string, any>[]; total: number };
  expect(total).toBe(3);
  const [denied, listed, init] = items;
  expect(init).toMatchObject({ method: "initialize", outcome: "ok", clientName: "audit-client", clientVersion: "9.9" });
  expect(listed).toMatchObject({
    method: "tools/call",
    toolName: "list_transactions",
    area: "activity",
    level: "read",
    outcome: "ok",
    arguments: { limit: 1 },
    userAgent: "audit-test/1.0",
    forwardedFor: "203.0.113.7",
    tokenId: metadata.id,
    tokenName: "test",
    clientName: "audit-client",
  });
  expect(listed.responseBytes).toBeGreaterThan(0);
  expect(denied).toMatchObject({ toolName: "create_transaction", outcome: "denied" });

  // A refused request of a known token is logged too.
  await request("/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ mcpEnabled: false }) }, owner.cookie);
  await post({ jsonrpc: "2.0", id: 4, method: "tools/list", params: {} });
  const afterDisable = (await (await request("/api/mcp/logs?outcome=denied", {}, owner.cookie)).json()) as { items: Record<string, any>[] };
  expect(afterDisable.items[0]).toMatchObject({ method: "HTTP POST", outcome: "denied", error: "mcp_disabled", httpStatus: 403 });

  // Another user sees none of it; revoking the token keeps the trail.
  const other = await newUser();
  expect(((await (await request("/api/mcp/logs", {}, other.cookie)).json()) as { total: number }).total).toBe(0);
  await request(`/api/mcp/tokens/${metadata.id}`, { method: "DELETE" }, owner.cookie);
  const kept = (await (await request("/api/mcp/logs", {}, owner.cookie)).json()) as { items: Record<string, any>[]; total: number };
  expect(kept.total).toBe(4);
  expect(kept.items[0]).toMatchObject({ tokenId: null, tokenName: "test" });
});

test("audit rows past the retention window are pruned on the user's next call, other users' are kept", async () => {
  const [owner, other] = [await newUser(), await newUser()];
  const [mine, theirs] = [await newToken(owner.cookie, ["activity:read"]), await newToken(other.cookie, ["activity:read"])];
  await mcp(mine.token, "tools/list");
  await mcp(theirs.token, "tools/list");
  const old = new Date(Date.now() - 91 * 86_400_000);
  await prisma.mcpAuditLog.updateMany({ where: { userId: { in: [owner.id, other.id] } }, data: { createdAt: old } });
  await mcp(mine.token, "tools/list");
  const rows = await prisma.mcpAuditLog.findMany({ where: { userId: { in: [owner.id, other.id] } } });
  expect(rows.filter((row) => row.userId === owner.id).map((row) => row.createdAt > old)).toEqual([true]);
  expect(rows.filter((row) => row.userId === other.id).length).toBe(1);
});

test("hardening: GET is 405, foreign Origin 403, 401 points at OAuth metadata, unknown tools are JSON-RPC errors", async () => {
  const owner = await newUser();
  const { token } = await newToken(owner.cookie, ["activity:read"]);

  const get = await request("/api/mcp", { headers: { authorization: `Bearer ${token}` } });
  expect(get.status).toBe(405);
  const foreign = await request("/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, origin: "https://evil.example", "content-type": "application/json" },
    body: "{}",
  });
  expect(foreign.status).toBe(403);

  const anonymous = await request("/api/mcp", { method: "POST", body: "{}" });
  expect(anonymous.status).toBe(401);
  expect(anonymous.headers.get("www-authenticate")).toContain('resource_metadata="');
  const forged = await request("/api/mcp", { method: "POST", headers: { authorization: "Bearer not-a-real-token" }, body: "{}" });
  expect(forged.headers.get("www-authenticate")).toContain('error="invalid_token"');

  const big = await request("/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify(Array.from({ length: 51 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "tools/list" }))),
  });
  expect(big.status).toBe(413);
  // The cap counts bytes, not characters: 400k three-byte characters are 1.2 MB.
  const wide = await request("/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { pad: "€".repeat(400_000) } }),
  });
  expect(wide.status).toBe(413);

  const hidden = await call(token, "create_transaction", {});
  expect(hidden.body.error.code).toBe(-32602);
  // A path argument cannot name a sibling static route (DELETE /debts/snapshots is the bulk delete).
  const { token: full } = await newToken(owner.cookie, ["wealth:write", "delete"]);
  const sneaky = await call(full, "delete_debt", { id: "snapshots" });
  expect(sneaky.body.result.isError).toBe(true);
});

test("insights-only tokens get dashboard aggregates without movement or position rows", async () => {
  const owner = await newUser();
  const { token } = await newToken(owner.cookie, ["insights:read"]);
  const dashboard = JSON.parse((await call(token, "get_dashboard", {})).body.result.content[0].text);
  expect(dashboard.cashFlowSeries).toBeArray();
  expect(dashboard.recentTransactions).toBeUndefined();
  expect(dashboard.netWorth.holdings).toBeUndefined();
  expect(await toolNames(token)).not.toContain("list_notifications");
});

// OAuth: dynamic registration, authorization code + PKCE, consent narrowed by the user, refresh, revoke.
test("OAuth clients get the scopes the user consented to, refresh, and lose access when disconnected", async () => {
  const owner = await newUser();
  const authFetch = (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("cookie", owner.cookie);
    headers.set("x-forwarded-for", "198.51.100.200");
    return auth.handler(new Request(`http://localhost:3001/api/auth${path}`, { ...init, headers }));
  };
  const redirectUri = "http://127.0.0.1:33418/callback";
  // RFC 8707: MCP clients name the MCP endpoint as the resource, as discovery advertises it.
  const resource = `${new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3001").origin}/api/mcp`;

  const registered = await auth.handler(
    new Request("http://localhost:3001/api/auth/oauth2/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "Test Assistant",
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      }),
    }),
  );
  expect(registered.status).toBeLessThan(300);
  const { client_id: clientId } = (await registered.json()) as { client_id: string };

  const verifier = crypto.randomUUID() + crypto.randomUUID();
  const challenge = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))).toString("base64url");
  const authorize = await authFetch(
    `/oauth2/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: "activity:read activity:write wealth:read delete offline_access",
      state: "s1",
      code_challenge: challenge,
      code_challenge_method: "S256",
      resource,
    })}`,
    { headers: { accept: "application/json" } },
  );
  const consentUrl = new URL(
    authorize.headers.get("location") ?? ((await authorize.json()) as { url: string }).url,
  );
  expect(consentUrl.pathname).toBe("/oauth/consent");

  // The user grants Activity read only, although the app asked for write and deletions too.
  const consent = await authFetch("/oauth2/consent", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ accept: true, scope: "activity:read offline_access", oauth_query: consentUrl.search.slice(1) }),
  });
  expect(consent.status).toBe(200);
  const consentBody = (await consent.json()) as { url?: string; redirect_uri?: string };
  const callback = new URL(consentBody.url ?? consentBody.redirect_uri!);
  expect(callback.searchParams.get("state")).toBe("s1");

  const exchange = (body: Record<string, string>) =>
    auth.handler(
      new Request("http://localhost:3001/api/auth/oauth2/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: clientId, ...body }),
      }),
    );
  const issued = await exchange({
    grant_type: "authorization_code",
    code: callback.searchParams.get("code")!,
    redirect_uri: redirectUri,
    code_verifier: verifier,
    resource,
  });
  expect(issued.status).toBe(200);
  const tokens = (await issued.json()) as { access_token: string; refresh_token: string; scope: string };
  expect(tokens.refresh_token).toBeString();

  const names = await toolNames(tokens.access_token);
  expect(names).toContain("list_transactions");
  expect(names).not.toContain("create_transaction");
  expect(names).not.toContain("list_accounts");
  expect((await call(tokens.access_token, "list_transactions", { limit: 1 })).body.result.isError).toBeUndefined();

  const refreshed = await exchange({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, resource });
  expect(refreshed.status).toBe(200);
  const renewed = (await refreshed.json()) as { access_token: string; refresh_token: string };
  expect((await mcp(renewed.access_token, "tools/list")).status).toBe(200);

  const apps = (await (await request("/api/mcp/oauth-apps", {}, owner.cookie)).json()) as { apps: { clientId: string; name: string; scopes: string[] }[] };
  expect(apps.apps).toEqual([expect.objectContaining({ clientId, name: "Test Assistant", scopes: ["activity:read", "offline_access"] })]);
  const logs = (await (await request("/api/mcp/logs", {}, owner.cookie)).json()) as { items: Record<string, any>[] };
  expect(logs.items[0]).toMatchObject({ authMethod: "oauth", oauthClientId: clientId, tokenName: "Test Assistant" });

  // The MCP switch applies to OAuth apps too.
  const json = { "content-type": "application/json" };
  await request("/api/settings", { method: "PUT", headers: json, body: JSON.stringify({ mcpEnabled: false }) }, owner.cookie);
  expect((await mcp(renewed.access_token, "tools/list")).status).toBe(403);
  await request("/api/settings", { method: "PUT", headers: json, body: JSON.stringify({ mcpEnabled: true }) }, owner.cookie);

  // A code issued but not yet exchanged when the app is disconnected must die with it.
  const pendingVerifier = crypto.randomUUID() + crypto.randomUUID();
  const pendingChallenge = Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pendingVerifier)),
  ).toString("base64url");
  const again = await authFetch(
    `/oauth2/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: "activity:read offline_access",
      state: "s2",
      code_challenge: pendingChallenge,
      code_challenge_method: "S256",
    })}`,
    { headers: { accept: "application/json" } },
  );
  // Already consented to these scopes: straight back to the client with a code.
  const againUrl = new URL(again.headers.get("location") ?? ((await again.json()) as { url: string }).url);
  const pendingCode = againUrl.searchParams.get("code");
  expect(pendingCode).toBeString();

  // Another user cannot disconnect it; the owner can, and every token dies with it.
  const other = await newUser();
  expect((await request(`/api/mcp/oauth-apps/${clientId}`, { method: "DELETE" }, other.cookie)).status).toBe(404);
  expect((await request(`/api/mcp/oauth-apps/${clientId}`, { method: "DELETE" }, owner.cookie)).status).toBe(200);
  expect((await mcp(renewed.access_token, "tools/list")).status).toBe(401);
  expect((await exchange({ grant_type: "refresh_token", refresh_token: renewed.refresh_token })).status).toBeGreaterThanOrEqual(400);
  const late = await exchange({
    grant_type: "authorization_code",
    code: pendingCode!,
    redirect_uri: redirectUri,
    code_verifier: pendingVerifier,
  });
  expect(late.status).toBeGreaterThanOrEqual(400);
});
