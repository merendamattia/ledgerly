import { afterAll, expect, test } from "bun:test";
import { app } from "../src/api/app.ts";
import { MCP_TOOLS } from "../src/api/mcp/catalog.ts";
import { allows } from "../src/api/mcp/tools.ts";
import { auth } from "../src/core/auth.ts";
import { config } from "../src/core/config.ts";
import { prisma } from "../src/core/db.ts";
import { redis } from "../src/core/redis.ts";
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
  expect(names).toContain("find_transactions");
  expect(names).not.toContain("save_activity");
  expect(names).not.toContain("list_wealth");
  const denied = await call(token, "save_activity", { entity: "transaction", data: { date: "2026-12-01", amount: 5, direction: "EXPENSE" } });
  expect(denied.body.error ?? denied.body.result?.isError).toBeTruthy();
  expect(await prisma.transaction.count({ where: { userId: owner.id } })).toBe(0);
});

test("write tools go through the API: validation, owner scoping, delete flag", async () => {
  const owner = await newUser();
  const other = await newUser();
  const { token } = await newToken(owner.cookie, ["activity:write"]);

  const invalid = await call(token, "save_activity", { entity: "transaction", data: { date: "2026-12-01", amount: -5, direction: "EXPENSE" } });
  expect(invalid.body.result?.isError ?? Boolean(invalid.body.error)).toBe(true);

  const created = await call(token, "save_activity", {
    entity: "transaction",
    data: { date: "2026-12-01", amount: 12.5, direction: "EXPENSE", note: "mcp lunch" },
  });
  expect(created.body.result.isError).toBeUndefined();
  const id = (JSON.parse(created.body.result.content[0].text) as { id: string }).id;
  const row = await prisma.transaction.findUniqueOrThrow({ where: { id } });
  expect(row.userId).toBe(owner.id);

  const listed = await call(token, "find_transactions", { search: "mcp lunch" });
  expect(listed.body.result.content[0].text).toContain(id);

  // Another user's token never sees or edits the owner's rows.
  const otherToken = (await newToken(other.cookie, ["activity:write", "delete"])).token;
  const foreign = await call(otherToken, "find_transactions", { id });
  expect(foreign.body.result.isError).toBe(true);
  const foreignDelete = await call(otherToken, "delete_activity", { entity: "transaction", id });
  expect(foreignDelete.body.result.isError).toBe(true);

  // Without the delete flag the delete tool doesn't exist for this token.
  expect(await toolNames(token)).not.toContain("delete_activity");
  const { token: deleter } = await newToken(owner.cookie, ["activity:write", "delete"]);
  const deleted = await call(deleter, "delete_activity", { entity: "transaction", id });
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
  const initialized = await post({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "audit-client", version: "9.9" } },
  });
  // A client that shows servers gets a name, a line about it and an icon without typing them in.
  const { serverInfo } = ((await initialized.json()) as { result: { serverInfo: Record<string, any> } }).result;
  expect(serverInfo).toMatchObject({ name: "ledgerly", title: "Ledgerly", description: expect.stringContaining("pension") });
  expect(serverInfo.icons.map((icon: { src: string }) => new URL(icon.src).pathname)).toEqual(["/icons/icon-192.png", "/icons/icon-512.png"]);
  await post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "find_transactions", arguments: { limit: 1 } } });
  await post({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "save_activity", arguments: { entity: "transaction", data: {} } } });

  const logs = await request("/api/mcp/logs", {}, owner.cookie);
  const { items, total } = (await logs.json()) as { items: Record<string, any>[]; total: number };
  expect(total).toBe(3);
  const [denied, listed, init] = items;
  expect(init).toMatchObject({ method: "initialize", outcome: "ok", clientName: "audit-client", clientVersion: "9.9" });
  expect(listed).toMatchObject({
    method: "tools/call",
    toolName: "find_transactions",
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
  expect(denied).toMatchObject({ toolName: "save_activity", outcome: "denied" });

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

test("a newer client's server/discover probe gets the 400 fallback and is audited as ok; other 400s stay errors", async () => {
  const owner = await newUser();
  const { token } = await newToken(owner.cookie, ["activity:read"]);
  const probe = (version: string) =>
    request("/api/mcp", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": version,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "server/discover", params: {} }),
    });
  expect((await probe("2026-07-28")).status).toBe(400);
  expect((await probe("1999-01-01")).status).toBe(400);
  // A newer client's probe that is not a JSON-RPC message fails for that reason, not for its version.
  const malformed = await request("/api/mcp", {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28",
    },
    body: JSON.stringify({ id: 1, method: "server/discover" }),
  });
  expect(malformed.status).toBe(400);
  const { items } = (await (await request("/api/mcp/logs", {}, owner.cookie)).json()) as { items: Record<string, any>[] };
  const [broken, older, newer] = items;
  expect(broken).toMatchObject({ method: "server/discover", outcome: "error", httpStatus: 400, protocolVersion: "2026-07-28" });
  expect(newer).toMatchObject({ method: "server/discover", outcome: "ok", httpStatus: 400, protocolVersion: "2026-07-28" });
  expect(newer.error ?? null).toBeNull();
  expect(older).toMatchObject({ method: "server/discover", outcome: "error", httpStatus: 400, protocolVersion: "1999-01-01" });
});

test("audit rows past the retention window are pruned on the user's first call of the day, other users' are kept", async () => {
  const [owner, other] = [await newUser(), await newUser()];
  const [mine, theirs] = [await newToken(owner.cookie, ["activity:read"]), await newToken(other.cookie, ["activity:read"])];
  await mcp(mine.token, "tools/list");
  await mcp(theirs.token, "tools/list");
  const old = new Date(Date.now() - 91 * 86_400_000);
  await prisma.mcpAuditLog.updateMany({ where: { userId: { in: [owner.id, other.id] } }, data: { createdAt: old } });
  // Same day: the prune already ran with the first call, the old rows stay until tomorrow.
  await mcp(mine.token, "tools/list");
  expect(await prisma.mcpAuditLog.count({ where: { userId: owner.id, createdAt: old } })).toBe(1);
  // Next day (the daily marker expired): the call prunes.
  await redis.del(`ledgerly:${config.APP_ENV}:mcp-audit-pruned:${owner.id}`);
  await mcp(mine.token, "tools/list");
  const rows = await prisma.mcpAuditLog.findMany({ where: { userId: { in: [owner.id, other.id] } } });
  expect(rows.filter((row) => row.userId === owner.id).map((row) => row.createdAt > old)).toEqual([true, true]);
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

  const hidden = await call(token, "save_activity", {});
  expect(hidden.body.error.code).toBe(-32602);
  // A path argument cannot name a sibling static route (DELETE /debts/snapshots is the bulk delete).
  const { token: full } = await newToken(owner.cookie, ["wealth:write", "delete"]);
  const sneaky = await call(full, "delete_wealth", { entity: "debt", id: "snapshots" });
  expect(sneaky.body.result.isError).toBe(true);
});

test("insights-only tokens get dashboard aggregates without movement or position rows", async () => {
  const owner = await newUser();
  const { token } = await newToken(owner.cookie, ["insights:read"]);
  const dashboard = JSON.parse((await call(token, "get_dashboard", {})).body.result.content[0].text);
  expect(dashboard.cashFlowSeries).toBeArray();
  expect(dashboard.recentTransactions).toBeUndefined();
  expect(dashboard.netWorth.holdings).toBeUndefined();
  expect(await toolNames(token)).not.toContain("list_activity");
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
  expect(names).toContain("find_transactions");
  expect(names).not.toContain("save_activity");
  expect(names).not.toContain("list_wealth");
  expect((await call(tokens.access_token, "find_transactions", { limit: 1 })).body.result.isError).toBeUndefined();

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

function mcpResultJson<T>(response: Awaited<ReturnType<typeof call>>): T {
  expect(response.status).toBe(200);
  expect(response.body.error).toBeUndefined();
  expect(response.body.result.isError).toBeUndefined();
  return JSON.parse(response.body.result.content[0].text) as T;
}

test("every advertised MCP tool maps to a registered API method and path", () => {
  const routes = new Set(app.routes.map(({ method, path }) => `${method} ${path}`));
  const missing = MCP_TOOLS.flatMap((tool) => tool.routes).flatMap(({ name, method, path }) => {
    const route = `${method} /api${path.replace(":fundId", ":id")}`;
    return routes.has(route) ? [] : [`${name}: ${route}`];
  });

  expect(missing).toEqual([]);
});

test("tools/list returns the exact inventory for every effective grant", async () => {
  const owner = await newUser();
  const levels = ["none", "read", "write"] as const;
  const assignments = levels.flatMap((activity) =>
    levels.flatMap((wealth) =>
      levels.map((insights) => ({ activity, wealth, insights })),
    ),
  );
  const visibleLevels = {
    none: [],
    read: ["read"],
    write: ["read", "write"],
    writeWithDelete: ["read", "write", "delete"],
  } as const;

  for (const assignment of assignments) {
    const areaScopes = Object.entries(assignment).flatMap(([area, level]) =>
      level === "none" ? [] : [`${area}:${level}`],
    );
    if (areaScopes.length === 0) continue;

    for (const deleteAllowed of [false, true]) {
      const scopes = deleteAllowed ? [...areaScopes, "delete"] : areaScopes;
      const { token } = await newToken(owner.cookie, scopes);
      const expected = MCP_TOOLS.filter(({ area, level }) => {
        const grant = assignment[area];
        const allowed: readonly string[] =
          visibleLevels[grant === "write" && deleteAllowed ? "writeWithDelete" : grant];
        return allowed.includes(level);
      }).map(({ name }) => name).sort();

      expect({ scopes, names: (await toolNames(token)).sort() })
        .toEqual({ scopes, names: expected });
    }
  }
}, 30_000);

test("expiry accepts only 7, 30, 90 or 365 days and audits expired credentials", async () => {
  const owner = await newUser();
  const day = 86_400_000;

  for (const expiresInDays of [undefined, null, 0, 8, 366, "30"]) {
    const response = await request("/api/mcp/tokens", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "test", scopes: ["activity:read"], expiresInDays }),
    }, owner.cookie);
    expect(response.status).toBe(400);
  }
  expect(await prisma.mcpToken.count({ where: { userId: owner.id } })).toBe(0);

  for (const days of [7, 30, 90, 365]) {
    const before = Date.now();
    const { token, metadata } = await newToken(owner.cookie, ["activity:read"], days);
    const expiry = Date.parse(metadata.expiresAt);
    expect(expiry).toBeGreaterThanOrEqual(before + days * day);
    expect(expiry).toBeLessThanOrEqual(Date.now() + days * day);

    if (days !== 7) continue;
    await prisma.mcpToken.update({
      where: { id: metadata.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await mcp(token, "tools/list")).status).toBe(401);

    const logs = await request(`/api/mcp/logs?tokenId=${metadata.id}`, {}, owner.cookie);
    expect(logs.status).toBe(200);
    const { items, total } = await logs.json() as {
      items: { durationMs: number }[];
      total: number;
    };
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({
      tokenId: metadata.id,
      tokenName: "test",
      authMethod: "token",
      method: "HTTP POST",
      outcome: "denied",
      error: "token_expired",
      httpStatus: 401,
    });
    expect(items[0].durationMs).toBeGreaterThanOrEqual(0);
  }
});

test("rotation preserves the grant and renews the original lifetime", async () => {
  const owner = await newUser();
  const other = await newUser();
  const scopes = ["activity:read", "wealth:write", "delete"];
  const { token, metadata } = await newToken(owner.cookie, scopes, 30);
  const rotatePath = `/api/mcp/tokens/${metadata.id}/rotate`;
  const day = 86_400_000;
  const now = Date.now();

  // An aged 30-day token with only 10 days left.
  await prisma.mcpToken.update({
    where: { id: metadata.id },
    data: { createdAt: new Date(now - 20 * day), expiresAt: new Date(now + 10 * day) },
  });
  expect((await request(rotatePath, { method: "POST" }, other.cookie)).status).toBe(404);
  const originalTools = (await toolNames(token)).sort();

  const before = Date.now();
  const response = await request(rotatePath, { method: "POST" }, owner.cookie);
  const after = Date.now();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const rotated = await response.json() as {
    token: string;
    metadata: { id: string; scopes: string[]; expiresAt: string };
  };
  expect(rotated.token).not.toBe(token);
  expect(rotated.metadata).toMatchObject({ id: metadata.id, scopes });
  expect(Date.parse(rotated.metadata.expiresAt)).toBeGreaterThanOrEqual(before + 30 * day);
  expect(Date.parse(rotated.metadata.expiresAt)).toBeLessThanOrEqual(after + 30 * day);

  const stored = await prisma.mcpToken.findUniqueOrThrow({ where: { id: metadata.id } });
  expect(stored.tokenHash).toBe(new Bun.CryptoHasher("sha256").update(rotated.token).digest("hex"));
  expect((await mcp(token, "tools/list")).status).toBe(401);
  expect((await toolNames(rotated.token)).sort()).toEqual(originalTools);

  const list = await request("/api/mcp/tokens", {}, owner.cookie);
  expect(list.status).toBe(200);
  const text = await list.text();
  expect(text).not.toContain(token);
  expect(text).not.toContain(rotated.token);
  expect(text).not.toContain(stored.tokenHash);
  expect(await (await request("/api/mcp/tokens", {}, other.cookie)).json())
    .toEqual({ tokens: [] });
});

test("Wealth writes and Insights totals stay with the authenticated owner", async () => {
  const owner = await newUser();
  const other = await newUser();
  const mine = (await newToken(owner.cookie, ["wealth:write", "delete"])).token;
  const theirs = (await newToken(other.cookie, ["wealth:write", "delete"])).token;
  const myInsights = (await newToken(owner.cookie, ["insights:read"])).token;
  const theirInsights = (await newToken(other.cookie, ["insights:read"])).token;

  const createAccount = async (token: string, name: string, balance: number) =>
    mcpResultJson<{ id: string; userId: string }>(await call(token, "save_wealth", {
      entity: "account",
      data: { name, currency: "EUR", balance },
    }));
  const myAccount = await createAccount(mine, "Owner cash", 137);
  const theirAccount = await createAccount(theirs, "Other cash", 911);
  // Results leave owner ids out; the rows themselves belong to the caller.
  expect(myAccount.userId).toBeUndefined();
  expect((await prisma.cashAccount.findUniqueOrThrow({ where: { id: myAccount.id } })).userId).toBe(owner.id);
  expect((await prisma.cashAccount.findUniqueOrThrow({ where: { id: theirAccount.id } })).userId).toBe(other.id);

  const listed = mcpResultJson<{ id: string }[]>(await call(mine, "list_wealth", { entity: "accounts" }));
  expect(listed.map(({ id }) => id)).toEqual([myAccount.id]);

  const update = (token: string) => call(token, "save_wealth", {
    entity: "account",
    id: myAccount.id,
    data: { balance: 211 },
  });
  for (const denied of [
    await update(theirs),
    await call(theirs, "delete_wealth", { entity: "account", id: myAccount.id }),
  ]) {
    expect(denied.body.result.isError).toBe(true);
    expect(denied.body.result.content[0].text).toMatch(/^HTTP 404:/);
  }

  const total = async (token: string) =>
    mcpResultJson<{ netWorth: { total: number } }>(
      await call(token, "get_dashboard", {}),
    ).netWorth.total;

  expect(await total(myInsights)).toBe(137);
  expect(await total(theirInsights)).toBe(911);
  expect(mcpResultJson<{ balance: number }>(await update(mine)).balance).toBe(211);
  expect(await total(myInsights)).toBe(211);
  expect(await total(theirInsights)).toBe(911);
});

test("refresh_analysis requires Insights write and queues only its owner's forecast", async () => {
  const { financialForecastQueue } = await import("../src/core/financialAnalysisQueue.ts");
  const owner = await newUser();
  const other = await newUser();
  const reader = (await newToken(owner.cookie, ["insights:read", "wealth:write"])).token;
  const writer = (await newToken(owner.cookie, ["insights:write"])).token;
  const otherReader = (await newToken(other.cookie, ["insights:read"])).token;
  const ownerState = () => prisma.financialForecastState.findUnique({
    where: { userId: owner.id },
  });

  try {
    expect(await toolNames(reader)).not.toContain("refresh_analysis");
    expect((await call(reader, "refresh_analysis", {})).body.error.code).toBe(-32602);
    expect(await ownerState()).toBeNull();

    expect(await toolNames(writer)).toContain("refresh_analysis");
    expect(mcpResultJson(await call(writer, "refresh_analysis", {})))
      .toEqual({ status: "QUEUED" });

    const state = await ownerState();
    expect(state).toMatchObject({ status: "PENDING", queueJobId: expect.any(String) });
    // A worker running alongside the tests (local dev) may already have taken and removed the job.
    const job = await financialForecastQueue.getJob(state!.queueJobId!);
    if (job) expect(job.data).toEqual({ userId: owner.id, generationId: state!.queueJobId });

    expect(mcpResultJson(await call(reader, "get_analysis", {})))
      .toMatchObject({ generation: { status: "PENDING" } });
    expect(mcpResultJson(await call(otherReader, "get_analysis", {})))
      .toEqual({}); // null fields are omitted: no generation and no forecast for this owner
  } finally {
    const state = await ownerState();
    if (state?.queueJobId) await financialForecastQueue.remove(state.queueJobId);
  }
});

test("OAuth discovery leads to public registration, required PKCE and bounded consent", async () => {
  const { wellKnownRoutes } = await import("../src/api/wellKnown.ts");
  const { config } = await import("../src/core/config.ts");
  const owner = await newUser();
  const origin = new URL(config.BETTER_AUTH_URL).origin;
  const resource = `${origin}/api/mcp`;
  const issuer = `${origin}/api/auth`;
  const metadataUrl = `${origin}/.well-known/oauth-protected-resource/api/mcp`;
  const scopes = [
    "activity:read", "activity:write", "wealth:read", "wealth:write",
    "insights:read", "insights:write", "delete", "offline_access",
  ].sort();

  const denied = await request("/api/mcp", { method: "POST" });
  expect(denied.status).toBe(401);
  expect(denied.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${metadataUrl}"`);

  const resourceResponse = await wellKnownRoutes.request(metadataUrl);
  expect(resourceResponse.status).toBe(200);
  const resourceDoc = await resourceResponse.json() as { scopes_supported: string[] };
  expect(resourceDoc).toMatchObject({
    resource,
    authorization_servers: [issuer],
    bearer_methods_supported: ["header"],
  });
  expect(resourceDoc.scopes_supported.sort()).toEqual(scopes);

  const serverResponse = await wellKnownRoutes.request(
    `${origin}/.well-known/oauth-authorization-server/api/auth`,
  );
  expect(serverResponse.status).toBe(200);
  const metadata = await serverResponse.json() as {
    authorization_endpoint: string;
    token_endpoint: string;
    registration_endpoint: string;
    scopes_supported: string[];
  };
  expect(metadata).toMatchObject({
    issuer,
    authorization_endpoint: `${issuer}/oauth2/authorize`,
    token_endpoint: `${issuer}/oauth2/token`,
    registration_endpoint: `${issuer}/oauth2/register`,
    response_types_supported: ["code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: expect.arrayContaining(["none"]),
    grant_types_supported: expect.arrayContaining(["authorization_code", "refresh_token"]),
  });
  expect(metadata.scopes_supported.sort()).toEqual(scopes);

  const json = { "content-type": "application/json" };
  const redirectUri = "http://127.0.0.1:33419/callback";
  const registration = await app.fetch(new Request(metadata.registration_endpoint, {
    method: "POST",
    headers: json,
    body: JSON.stringify({
      client_name: "MCP discovery test",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code"],
      response_types: ["code"],
    }),
  }));
  expect([200, 201]).toContain(registration.status);
  const { client_id: clientId } = await registration.json() as { client_id: string };
  expect(clientId).toBeString();
  expect(clientId.length).toBeGreaterThan(0);

  try {
    const authorize = async (pkce: Record<string, string>) => {
      const url = new URL(metadata.authorization_endpoint);
      url.search = new URLSearchParams({
        response_type: "code",
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: "activity:read activity:write wealth:read",
        state: "mcp-discovery",
        resource,
        ...pkce,
      }).toString();
      const response = await app.fetch(new Request(url, {
        headers: { cookie: owner.cookie, accept: "application/json" },
      }));
      expect(response.status).toBe(200);
      return new URL((await response.json() as { url: string }).url);
    };

    const missingPkce = await authorize({});
    expect(missingPkce.searchParams.get("error")).toBe("invalid_request");
    expect(missingPkce.searchParams.has("code")).toBe(false);

    const verifier = crypto.randomUUID() + crypto.randomUUID();
    const challenge = new Bun.CryptoHasher("sha256").update(verifier).digest("base64url");
    const consentUrl = await authorize({ code_challenge: challenge, code_challenge_method: "S256" });
    expect(consentUrl.pathname).toBe("/oauth/consent");

    const consent = (scope: string) => app.fetch(new Request(`${issuer}/oauth2/consent`, {
      method: "POST",
      headers: { ...json, cookie: owner.cookie, origin: new URL(config.FRONTEND_URL).origin },
      body: JSON.stringify({ accept: true, scope, oauth_query: consentUrl.search.slice(1) }),
    }));

    const widened = await consent("activity:read wealth:write");
    expect(widened.status).toBe(400);
    expect(await widened.json()).toMatchObject({ error: "invalid_request" });
    expect(await (await request("/api/mcp/oauth-apps", {}, owner.cookie)).json())
      .toEqual({ apps: [] });

    const narrowed = await consent("activity:read");
    expect(narrowed.status).toBe(200);
    const callbackBody = await narrowed.json() as { url?: string; redirect_uri?: string };
    const callback = new URL(callbackBody.url ?? callbackBody.redirect_uri!);
    const code = callback.searchParams.get("code");
    expect(code).toBeString();

    const exchange = await app.fetch(new Request(metadata.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        code: code!,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        resource,
      }),
    }));
    expect(exchange.status).toBe(200);
    const issued = await exchange.json() as { access_token: string; scope: string };
    expect(issued.scope).toBe("activity:read");
    expect(await toolNames(issued.access_token)).toContain("find_transactions");
    expect((await call(issued.access_token, "save_wealth", {})).body.error.code).toBe(-32602);
  } finally {
    // Anonymous DCR records and unexchanged codes do not cascade from the user.
    await prisma.verification.deleteMany({
      where: { value: { contains: `"client_id":"${clientId}"` } },
    });
    await prisma.oauthClient.deleteMany({ where: { clientId } });
  }
});

test("the MCP SDK connects over HTTP and the audit log records its socket IP", async () => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StreamableHTTPClientTransport } = await import(
    "@modelcontextprotocol/sdk/client/streamableHttp.js"
  );
  const owner = await newUser();
  const { token, metadata } = await newToken(owner.cookie, ["activity:read"]);
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (req, bunServer) => app.fetch(req, bunServer),
  });
  const client = new Client({ name: "ledgerly-sdk-test", version: "1.0.0" });

  try {
    await client.connect(new StreamableHTTPClientTransport(new URL("/api/mcp", server.url), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }));
    expect(client.getServerVersion()?.name).toBe("ledgerly");
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toContain("find_transactions");
    const result = await client.callTool({ name: "find_transactions", arguments: { limit: 1 } });
    expect(result.isError).toBeUndefined();

    const logs = await request(`/api/mcp/logs?tokenId=${metadata.id}`, {}, owner.cookie);
    expect(logs.status).toBe(200);
    expect(await logs.json()).toMatchObject({
      items: expect.arrayContaining([expect.objectContaining({
        method: "tools/call",
        toolName: "find_transactions",
        clientName: "ledgerly-sdk-test",
        clientVersion: "1.0.0",
        ip: "127.0.0.1",
        outcome: "ok",
      })]),
    });
  } finally {
    try {
      await client.close();
    } finally {
      await server.stop(true);
    }
  }
});

test("refusals of a known token are audited, secret-looking arguments are masked, users are rate-limited", async () => {
  const owner = await newUser();
  const { token, metadata } = await newToken(owner.cookie, ["activity:read"]);
  const headers = {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  expect((await request("/api/mcp", { headers })).status).toBe(405);
  const foreign = await request("/api/mcp", {
    method: "POST",
    headers: { ...headers, origin: "https://evil.example" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  expect(foreign.status).toBe(403);
  await call(token, "find_transactions", { limit: 1, password: "hunter2", note: "a\u0000b" });

  const rows = await prisma.mcpAuditLog.findMany({ where: { tokenId: metadata.id }, orderBy: { createdAt: "asc" } });
  expect(rows.map((row) => [row.method, row.outcome, row.error])).toEqual([
    ["HTTP GET", "denied", "method_not_allowed"],
    ["HTTP POST", "denied", "origin_not_allowed"],
    // Arguments the tool does not take are refused by name; their values never reach the log unmasked.
    ["tools/call", "error", "password, note: not used by this call. Its arguments are: search, from, to, categoryId, direction, limit, offset."],
  ]);
  expect(rows[2].arguments).toEqual({ limit: 1, password: "[redacted]", note: "ab" });

  // 300 messages a minute per user: seven full batches of 50 cross it.
  const batch = JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "tools/list" })));
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) {
    statuses.push((await request("/api/mcp", { method: "POST", headers, body: batch })).status);
  }
  expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
  expect(statuses.at(-1)).toBe(429);
});

test("CSV imports write through the app's own import paths, are all-or-nothing and safe to repeat", async () => {
  const owner = await newUser();
  const token = (await newToken(owner.cookie, ["activity:write", "wealth:write"])).token;
  const importCsv = (name: string, args: Record<string, unknown>) => call(token, name, args);
  const failure = (response: Awaited<ReturnType<typeof call>>) => {
    expect(response.body.result.isError).toBe(true);
    return response.body.result.content[0].text as string;
  };

  // Movements: a bad line stops everything and is named; sending the same table twice adds nothing.
  const bad = failure(await importCsv("import_transactions_csv", {
    csv: "date,amount,direction,category,note\n2026-01-31,12.50,EXPENSE,groceries,ok\n31-31-2026,abc,SIDEWAYS,,",
  }));
  expect(bad).toContain("Nothing imported, 1 line(s) to fix:");
  expect(bad).toContain("line 3:");
  expect(await prisma.transaction.count({ where: { userId: owner.id } })).toBe(0);
  expect(failure(await importCsv("import_transactions_csv", { csv: "date,amount\n2026-01-31,5" }))).toContain("missing: direction");
  // What a table gets wrong without looking wrong: each is refused, none is guessed at.
  const head = "date,amount,direction,note\n";
  for (const [rows, why] of [
    ['2026-01-31,10,EXPENSE,ok\n2026-02-01,20,EXPENSE,"unfinished', "never closed"],
    ["2026-01-31,10,EXPENSE,lunch,partner", "5 cells under 4 columns"],
    ["2026,10,EXPENSE,", "is not a date"],
    ["2026-01-31,10.005,EXPENSE,", "more than 2 decimals"],
    ["2026-01-31,1000000000000000000,EXPENSE,", "too large"],
    // '"1"2' must not be read as 12.
    ['2026-01-31,"1"2,EXPENSE,', "text after a closing quote"],
  ]) expect(failure(await importCsv("import_transactions_csv", { csv: head + rows }))).toContain(why);
  // A misspelt column would drop its values and still say "imported".
  expect(failure(await importCsv("import_transactions_csv", { csv: "date,amount,direction,description\n2026-01-31,10,EXPENSE,lunch" }))).toContain("does not take: description. Its columns are: date, amount, direction, category, note");
  expect(failure(await importCsv("import_transactions_csv", { csv: "date;amount;direction\n2026-01-31;1.234,56;EXPENSE" }))).toContain("is not a number");
  expect(failure(await importCsv("import_transactions_csv", { csv: "date,amount,AMOUNT,direction\n2026-01-31,10,20,EXPENSE" }))).toContain("twice: amount");
  expect(await prisma.transaction.count({ where: { userId: owner.id } })).toBe(0);

  const movements = "date;amount;direction;category;note\n31/01/2026;12,50;expense;Groceries;weekly shop #family\n2026-01-27;2100;INCOME;salary;";
  mcpResultJson(await importCsv("import_transactions_csv", { csv: movements }));
  mcpResultJson(await importCsv("import_transactions_csv", { csv: movements }));
  const stored = await prisma.transaction.findMany({ where: { userId: owner.id }, orderBy: { date: "asc" }, include: { category: true } });
  expect(stored.map((row) => [row.date.toISOString().slice(0, 10), Number(row.amount), row.direction, row.category?.name, row.note])).toEqual([
    ["2026-01-27", 2100, "INCOME", "salary", null],
    ["2026-01-31", 12.5, "EXPENSE", "groceries", "weekly shop #family"],
  ]);

  // Wealth: accounts and assets are named in the table, not by id.
  const broker = mcpResultJson<{ id: string }>(await call(token, "save_wealth", {
    entity: "account",
    data: { name: "Directa", currency: "EUR", balance: 1000, type: "BROKER" },
  }));
  const debt = mcpResultJson<{ id: string }>(await call(token, "save_wealth", {
    entity: "debt",
    data: { name: "Mutuo casa", currency: "EUR", amount: 98000 },
  }));
  const asset = mcpResultJson<{ id: string }>(await call(token, "save_asset", {
    action: "create_manual",
    data: { symbol: "GOLDBAR", name: "Gold bar", type: "COMMODITY", currency: "EUR", price: 60 },
  }));

  const unknown = failure(await importCsv("import_wealth_csv", {
    kind: "investment_transactions",
    csv: "date,side,asset,account,quantity,price\n2026-01-15,BUY,NOPE,Directa,3,128.70",
  }));
  expect(unknown).toContain('line 2: no asset "NOPE"');
  // A trade is checked line by line like every other table: no quantity, a fee in thousandths.
  const tradeHead = "date,side,asset,account,quantity,price,fee\n";
  expect(failure(await importCsv("import_wealth_csv", { kind: "investment_transactions", csv: `${tradeHead}2026-01-15,BUY,GOLDBAR,Directa,,58.70,` }))).toContain("line 2:");
  expect(failure(await importCsv("import_wealth_csv", { kind: "investment_transactions", csv: `${tradeHead}2026-01-15,BUY,GOLDBAR,Directa,3,58.70,0.001` }))).toContain("more than 2 decimals");
  expect(await prisma.investmentTransaction.count({ where: { userId: owner.id } })).toBe(0);
  const trades = "date,side,asset,account,quantity,price,fee,note\n2026-01-15,BUY,goldbar,directa,3,58.70,1.50,monthly plan\n2026-02-15,SELL,GOLDBAR,Directa,1,61,,";
  mcpResultJson(await importCsv("import_wealth_csv", { kind: "investment_transactions", csv: trades }));
  mcpResultJson(await importCsv("import_wealth_csv", { kind: "investment_transactions", csv: trades }));
  const txs = await prisma.investmentTransaction.findMany({ where: { userId: owner.id }, orderBy: { date: "asc" } });
  expect(txs.map((tx) => [tx.side, tx.tickerId, tx.cashAccountId, Number(tx.quantity), Number(tx.price), Number(tx.fee)])).toEqual([
    ["BUY", asset.id, broker.id, 3, 58.7, 1.5],
    ["SELL", asset.id, broker.id, 1, 61, 0],
  ]);
  // A position left stale (the recompute failed after the insert) is repaired by sending the table again.
  await prisma.holding.updateMany({ where: { userId: owner.id, tickerId: asset.id }, data: { quantity: 999 } });
  mcpResultJson(await importCsv("import_wealth_csv", { kind: "investment_transactions", csv: trades }));
  expect(Number((await prisma.holding.findFirstOrThrow({ where: { userId: owner.id, tickerId: asset.id } })).quantity)).toBe(2);

  expect(failure(await importCsv("import_wealth_csv", { kind: "balance_snapshots", csv: "date,Nowhere\n2026-01-31,5" }))).toContain('no account or debt "nowhere"');
  expect(failure(await importCsv("import_wealth_csv", { kind: "balance_snapshots", csv: "date,Directa,directa\n2026-01-31,5,6" }))).toContain("same account or debt");
  expect(failure(await importCsv("import_wealth_csv", { kind: "balance_snapshots", csv: `date,Directa,${broker.id}\n2026-01-31,5,6` }))).toContain("same account or debt");
  // A debt is the amount owed: a minus sign would turn it into money owned. A day to come is no balance yet.
  expect(failure(await importCsv("import_wealth_csv", { kind: "balance_snapshots", csv: "date,Mutuo casa\n2026-01-31,-98000" }))).toContain("without a minus sign");
  expect(failure(await importCsv("import_wealth_csv", { kind: "balance_snapshots", csv: "date,Directa\n2999-01-31,5" }))).toContain("in the future");
  const balances = "date,Directa,Mutuo casa\n2026-01-31,-120.50,98000\n2026-02-28,5650.20,";
  mcpResultJson(await importCsv("import_wealth_csv", { kind: "balance_snapshots", csv: balances }));
  mcpResultJson(await importCsv("import_wealth_csv", { kind: "balance_snapshots", csv: balances.replace("5650.20", "5700") }));
  const imported = { gte: new Date("2026-01-01"), lte: new Date("2026-03-01") };
  const cash = await prisma.cashSnapshot.findMany({ where: { cashAccountId: broker.id, date: imported }, orderBy: { date: "asc" } });
  expect(cash.map((row) => [row.date.toISOString().slice(0, 10), Number(row.balance)])).toEqual([
    ["2026-01-31", -120.5],
    ["2026-02-28", 5700],
  ]);
  const owed = await prisma.debtSnapshot.findMany({ where: { debtId: debt.id, date: imported }, orderBy: { date: "asc" } });
  expect(owed.map((row) => [row.date.toISOString().slice(0, 10), Number(row.amount)])).toEqual([["2026-01-31", 98000]]);
  // The web import's own commit reads a sheet that writes the debt as a negative number the same way.
  const sheet = await request("/api/snapshots/import/commit", {
    method: "POST",
    headers: { cookie: owner.cookie, "content-type": "application/json" },
    body: JSON.stringify({ dateColumn: 0, columns: [{ action: "existing", index: 1, kind: "DEBT", id: debt.id }], rows: [["2026-01-15", "-97.000,00"]] }),
  });
  expect(sheet.status).toBeLessThan(300);
  expect(Number((await prisma.debtSnapshot.findFirstOrThrow({ where: { debtId: debt.id, date: new Date("2026-01-15") } })).amount)).toBe(97000);
  await prisma.debtSnapshot.deleteMany({ where: { debtId: debt.id, date: new Date("2026-01-15") } });

  // Pension: the three tables of a fund, by fundId.
  const fund = mcpResultJson<{ id: string }>(await call(token, "save_pension", { entity: "fund", data: { name: "Fon.Te. Dinamico" } }));
  expect(failure(await importCsv("import_wealth_csv", { kind: "pension_contributions", csv: "date,tfr\n2026-01-31,10" }))).toContain("fundId");
  const contributions = "date,tfr,employee,employer,note\n2026-01-31,152.30,45.00,45.00,January payslip\n2026-02-28,152.30,45,45,";
  expect(mcpResultJson<unknown>(await importCsv("import_wealth_csv", { kind: "pension_contributions", fundId: fund.id, csv: contributions }))).toEqual({ imported: 2, skipped: 0 });
  expect(mcpResultJson<unknown>(await importCsv("import_wealth_csv", { kind: "pension_contributions", fundId: fund.id, csv: `${contributions}\n2026-03-31,160,45,45,` }))).toEqual({ imported: 1, skipped: 2 });
  expect(failure(await importCsv("import_wealth_csv", { kind: "pension_contributions", fundId: fund.id, csv: "date,tfr\n2026-04-30,0" }))).toContain("line 2:");
  expect(failure(await importCsv("import_wealth_csv", { kind: "pension_contributions", fundId: fund.id, csv: "date,tfr,employeer\n2026-04-30,20,45" }))).toContain("does not take: employeer");
  expect(await prisma.pensionContribution.count({ where: { fundId: fund.id } })).toBe(3);
  // Two payments of the same day and size are two rows when their notes tell them apart.
  const sameDay = "date,employee,note\n2026-04-30,10,payslip\n2026-04-30,10,bonus";
  expect(mcpResultJson<unknown>(await importCsv("import_wealth_csv", { kind: "pension_contributions", fundId: fund.id, csv: sameDay }))).toEqual({ imported: 2, skipped: 0 });
  expect(mcpResultJson<unknown>(await importCsv("import_wealth_csv", { kind: "pension_contributions", fundId: fund.id, csv: sameDay }))).toEqual({ imported: 0, skipped: 2 });
  // Two equal rows in one table are two payments; sent again, both are already there.
  const twins = "date,employee\n2026-05-31,10\n2026-05-31,10";
  expect(mcpResultJson<unknown>(await importCsv("import_wealth_csv", { kind: "pension_contributions", fundId: fund.id, csv: twins }))).toEqual({ imported: 2, skipped: 0 });
  expect(mcpResultJson<unknown>(await importCsv("import_wealth_csv", { kind: "pension_contributions", fundId: fund.id, csv: twins }))).toEqual({ imported: 0, skipped: 2 });
  // The same table sent twice at once: the fund's lock makes the second see what the first saved.
  const racing = "date,employer\n2026-06-30,33";
  const both = await Promise.all([1, 2].map(() => importCsv("import_wealth_csv", { kind: "pension_contributions", fundId: fund.id, csv: racing })));
  expect(both.map((response) => mcpResultJson<{ imported: number }>(response).imported).sort()).toEqual([0, 1]);
  await prisma.pensionContribution.deleteMany({ where: { fundId: fund.id, date: { gte: new Date("2026-04-30") } } });

  const valuations = "date,value,units,note\n2026-01-31,1,,typed twice\n2026-01-31,25430.12,1012.4567,member area\n2026-02-28,25800,,";
  mcpResultJson(await importCsv("import_wealth_csv", { kind: "pension_valuations", fundId: fund.id, csv: valuations }));
  mcpResultJson(await importCsv("import_wealth_csv", { kind: "pension_valuations", fundId: fund.id, csv: valuations.replace("25800", "25900") }));
  const valued = await prisma.pensionValuation.findMany({ where: { fundId: fund.id }, orderBy: { date: "asc" } });
  expect(valued.map((row) => [row.date.toISOString().slice(0, 10), Number(row.value), row.units === null ? null : Number(row.units)])).toEqual([
    ["2026-01-31", 25430.12, 1012.4567],
    ["2026-02-28", 25900, null],
  ]);

  expect(failure(await importCsv("import_wealth_csv", { kind: "pension_unit_prices", fundId: fund.id, csv: "date,price\n2026-01-31,0.0000001" }))).toContain("more than 6 decimals");
  const prices = "date,price\n2026-01-31,25.118\n2026-02-28,25.304";
  mcpResultJson(await importCsv("import_wealth_csv", { kind: "pension_unit_prices", fundId: fund.id, csv: prices }));
  mcpResultJson(await importCsv("import_wealth_csv", { kind: "pension_unit_prices", fundId: fund.id, csv: prices.replace("25.304", "25.4") }));
  const priced = await prisma.pensionUnitPrice.findMany({ where: { fundId: fund.id }, orderBy: { date: "asc" } });
  expect(priced.map((row) => [row.date.toISOString().slice(0, 10), Number(row.price)])).toEqual([["2026-01-31", 25.118], ["2026-02-28", 25.4]]);

  // A table too long for the audit log is left out of it; what the call was about stays.
  const long = `date,price\n${Array.from({ length: 600 }, (_, i) => `${new Date(Date.UTC(1970, i + 1, 0)).toISOString().slice(0, 10)},          ${(10 + i / 100).toFixed(2)}`).join("\n")}`;
  expect(long.length).toBeGreaterThan(16_000);
  mcpResultJson(await importCsv("import_wealth_csv", { kind: "pension_unit_prices", fundId: fund.id, csv: long }));
  const audited = await prisma.mcpAuditLog.findFirstOrThrow({ where: { userId: owner.id, toolName: "import_wealth_csv" }, orderBy: { createdAt: "desc" } });
  expect(audited.arguments).toMatchObject({ kind: "pension_unit_prices", fundId: fund.id, csv: expect.stringMatching(/^\[\d+ characters\]$/) });
  await prisma.pensionUnitPrice.deleteMany({ where: { fundId: fund.id, date: { lt: new Date("2026-01-01") } } });

  // Another user's token cannot import into this fund.
  const other = await newUser();
  const theirs = (await newToken(other.cookie, ["wealth:write"])).token;
  failure(await call(theirs, "import_wealth_csv", { kind: "pension_unit_prices", fundId: fund.id, csv: prices }));
  failure(await call(theirs, "import_wealth_csv", { kind: "pension_contributions", fundId: fund.id, csv: contributions }));
  expect(await prisma.pensionContribution.count({ where: { fundId: fund.id } })).toBe(3);
  // An import needs write access: a read token doesn't list the tool.
  expect(await toolNames((await newToken(owner.cookie, ["wealth:read", "activity:read"])).token)).not.toContain("import_wealth_csv");
}, 30_000);

test("a client with the tool list from before the grouping keeps working, within the same scopes", async () => {
  const owner = await newUser();
  const token = (await newToken(owner.cookie, ["activity:write", "wealth:write"])).token;
  expect(await toolNames(token)).not.toContain("create_transaction");
  const created = mcpResultJson<{ id: string }>(await call(token, "create_transaction", {
    data: { date: "2026-12-01", amount: 9, direction: "EXPENSE", note: "old name" },
  }));
  expect(mcpResultJson<{ id: string }[]>(await call(token, "list_transactions", { search: "old name" })).map((row) => row.id)).toEqual([created.id]);
  mcpResultJson(await call(token, "update_transaction", { id: created.id, data: { amount: 10 } }));
  // The former list returned 100 rows by default, the grouped one 50: a caller paging by 100 skips none.
  await prisma.transaction.createMany({
    data: Array.from({ length: 60 }, (_, i) => ({ userId: owner.id, date: new Date("2026-11-01"), amount: i + 1, direction: "EXPENSE" as const, note: "paged" })),
  });
  expect(mcpResultJson<unknown[]>(await call(token, "list_transactions", { search: "paged" }))).toHaveLength(60);
  expect(mcpResultJson<unknown[]>(await call(token, "find_transactions", { search: "paged" }))).toHaveLength(50);
  expect(Number((await prisma.transaction.findUniqueOrThrow({ where: { id: created.id } })).amount)).toBe(10);
  // The pension "add" tools took the fund as `id`.
  const fund = mcpResultJson<{ id: string }>(await call(token, "create_pension_fund", { data: { name: "Old fund" } }));
  mcpResultJson(await call(token, "add_pension_valuation", { id: fund.id, data: { date: "2026-01-31", value: 100 } }));
  expect(await prisma.pensionValuation.count({ where: { fundId: fund.id } })).toBe(1);
  // No delete flag on this token: the old delete name is as unknown as the new one.
  expect((await call(token, "delete_transaction", { id: created.id })).body.error.code).toBe(-32602);
  // The log knows a former name for what it is: its area and level, and a scope refusal as "denied".
  const logged = await prisma.mcpAuditLog.findMany({ where: { userId: owner.id, toolName: { in: ["update_transaction", "delete_transaction"] } } });
  expect(logged.map((row) => [row.toolName, row.area, row.level, row.outcome]).sort()).toEqual([
    ["delete_transaction", "activity", "delete", "denied"],
    ["update_transaction", "activity", "write", "ok"],
  ]);
  // The CSV imports are new: they have no former name.
  expect((await call(token, "import_transactions", { csv: "date,amount,direction\n2026-01-31,1,EXPENSE" })).body.error.code).toBe(-32602);
  const reader = (await newToken(owner.cookie, ["insights:read"])).token;
  expect((await call(reader, "list_transactions", {})).body.error.code).toBe(-32602);
  expect((await call(reader, "asset_matrix", {})).body.error.code).toBe(-32602);
});

test("a grouped tool refuses fields of another record kind and names the ones it takes", async () => {
  const owner = await newUser();
  const token = (await newToken(owner.cookie, ["activity:write", "wealth:write"])).token;
  const text = async (name: string, args: Record<string, unknown>) => {
    const response = await call(token, name, args);
    expect(response.body.result.isError).toBe(true);
    return response.body.result.content[0].text as string;
  };
  const stray = await text("save_wealth", { entity: "account", data: { name: "Cash", currency: "EUR", balance: 1, amount: 5 } });
  expect(stray).toContain("data has fields this record does not take: amount");
  expect(stray).toContain("balance");
  expect(await prisma.cashAccount.count({ where: { userId: owner.id, name: "Cash" } })).toBe(0);
  expect(await text("save_wealth", { entity: "nothing", data: {} })).toContain("entity must be one of: account, debt");
  expect(await text("save_pension", { entity: "valuation", data: { date: "2026-01-31", value: 10 } })).toContain("fundId");
  expect(await text("mark_notifications_read", {})).toContain("all: true");

  // A filter the chosen branch ignores would give an answer that looks filtered: refused instead.
  expect(await text("summarize_transactions", { by: "tag", search: "#travel" })).toContain("search: not used by this call");
  expect(await text("wealth_history", { entity: "debt_snapshots", cashAccountId: "cjld2cjxh0000qzrmn831i7rn" })).toContain("cashAccountId: not used by this call");
  // A date that is not a date string would be stored as 1970.
  expect(await text("save_activity", { entity: "transaction", data: { date: null, amount: 5, direction: "EXPENSE" } })).toBe("data.date must be a date like 2026-01-31");
  expect(await text("find_transactions", { from: 2026 })).toBe("from must be a date like 2026-01-31");
  // ...a day that does not exist as the 3rd of March, and a time as another day; lists are checked too.
  expect(await text("save_activity", { entity: "transaction", data: { date: "2026-02-31", amount: 5, direction: "EXPENSE" } })).toBe("data.date must be a date like 2026-01-31");
  expect(await text("save_activity", { entity: "transaction", data: { date: "2026-01-31 10:00", amount: 5, direction: "EXPENSE" } })).toBe("data.date must be a date like 2026-01-31");
  const priced = mcpResultJson<{ id: string }>(await call(token, "save_pension", { entity: "fund", data: { name: "Priced" } }));
  expect(await text("save_pension", { entity: "unit_price", fundId: priced.id, data: { prices: [{ date: "2026-01-31", price: 1 }, { date: null, price: 2 }] } })).toBe("data.prices[1].date must be a date like 2026-01-31");
  expect(await prisma.pensionUnitPrice.count({ where: { fundId: priced.id } })).toBe(0);
  expect(await text("mark_notifications_read", { id: "cjld2cjxh0000qzrmn831i7rn", all: true })).toBe("Pass id or all, not both");
  expect(await text("save_wealth", { entity: ["account"], data: {} })).toContain("entity must be one of");
  expect(await prisma.transaction.count({ where: { userId: owner.id } })).toBe(0);
  // Clients that send null for every optional argument still get an answer.
  mcpResultJson(await call(token, "find_transactions", { search: null, from: null, id: null, limit: 5 }));
  mcpResultJson(await call(token, "summarize_transactions", { by: null, search: null }));
  // null is a value where a field can be cleared: a rule that never ends has no end date.
  const rule = mcpResultJson<{ id: string }>(await call(token, "save_activity", {
    entity: "recurring",
    data: { amount: 5, direction: "EXPENSE", intervalUnit: "MONTH", intervalCount: 1, startDate: "2027-01-01", endMode: "ON_DATE", endDate: "2027-06-30" },
  }));
  mcpResultJson(await call(token, "save_activity", { entity: "recurring", id: rule.id, data: { endMode: "NEVER", endDate: null } }));
  expect(await prisma.recurringExpense.findUniqueOrThrow({ where: { id: rule.id } })).toMatchObject({ endMode: "NEVER", endDate: null });

  // Editing one field of a fund leaves the others alone, its currency included.
  const fund = mcpResultJson<{ id: string }>(await call(token, "save_pension", { entity: "fund", data: { name: "US plan", currency: "usd" } }));
  mcpResultJson(await call(token, "save_pension", { entity: "fund", id: fund.id, data: { note: "Updated" } }));
  expect(await prisma.pensionFund.findUniqueOrThrow({ where: { id: fund.id } })).toMatchObject({ currency: "USD", note: "Updated", name: "US plan" });
});
