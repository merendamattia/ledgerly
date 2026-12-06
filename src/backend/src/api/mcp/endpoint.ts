import type { Context } from "hono";
import { getConnInfo } from "hono/bun";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import { logger } from "../../core/logger.ts";
import { redis } from "../../core/redis.ts";
import { mcpAuditLogRepository, type McpAuditEntry } from "../../repositories/mcpAuditLog.ts";
import { MCP_RESOURCE_METADATA } from "../../core/auth.ts";
import { config } from "../../core/config.ts";
import { mcpTokenRepository } from "../../repositories/mcpToken.ts";
import { oauthGrantRepository } from "../../repositories/oauthGrant.ts";
import type { AppEnv, AuthUser } from "../types.ts";
import { handleMcpRequest, resolveTool } from "./server.ts";
import { allows } from "./tools.ts";

type RpcMessage = { id?: string | number | null; method?: string; params?: Record<string, unknown> };
type RpcOutcome = { error?: string; bytes: number };

const MAX_BODY_BYTES = 1_048_576;
const MAX_BATCH = 50;
// Fixed one-minute windows in Redis. Per address before the credential is looked up (no database
// work for floods of bad tokens), per user for JSON-RPC messages once it is known.
const RATE_WINDOW_SECONDS = 60;
const ADDRESS_LIMIT = 600;
const USER_MESSAGE_LIMIT = 300;
const AUDIT_ARGUMENTS_MAX_CHARS = 16_000;
const SECRET_KEY = /^(password|secret|token|access_?token|refresh_?token|authorization|api_?key|client_?secret)$/i;
const FRONTEND_ORIGIN = new URL(config.FRONTEND_URL).origin;

/** The body as text, or null past MAX_BODY_BYTES (stops reading there). */
async function readCapped(request: { body: ReadableStream<Uint8Array> | null }): Promise<string | null> {
  if (!request.body) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const header = (c: Context<AppEnv>, name: string) => c.req.header(name)?.slice(0, 500) ?? null;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined; // The transport answers -32700 itself.
  }
}

/** The JSON-RPC messages of a parsed POST body (one or a batch). */
function readMessages(body: unknown): RpcMessage[] {
  return (Array.isArray(body) ? body : [body]).filter((m): m is RpcMessage => Boolean(m) && typeof m === "object");
}

/** Per JSON-RPC id: the protocol or tool error, and the size of what went back. */
async function readOutcomes(response: Response): Promise<Map<string, RpcOutcome>> {
  const outcomes = new Map<string, RpcOutcome>();
  if (!response.headers.get("content-type")?.includes("application/json")) return outcomes;
  try {
    const body = (await response.clone().json()) as unknown;
    for (const message of (Array.isArray(body) ? body : [body]) as Record<string, any>[]) {
      if (message?.id == null) continue;
      const result = message.result as { isError?: boolean; content?: { text?: string }[] } | undefined;
      const error =
        (message.error as { message?: string } | undefined)?.message ??
        (result?.isError ? String(result.content?.[0]?.text ?? "Tool error") : undefined);
      outcomes.set(String(message.id), {
        error: error?.slice(0, 2000),
        bytes: JSON.stringify(message.result ?? message.error ?? null).length,
      });
    }
  } catch {
    // An unreadable response still gets its HTTP status logged.
  }
  return outcomes;
}

function connectionIp(c: Context<AppEnv>): string | null {
  try {
    return getConnInfo(c).remote.address ?? null;
  } catch {
    return null; // In-process requests (tests) have no socket.
  }
}

/**
 * Adds `cost` to this minute's counter and says whether it is over `limit`. Fails open: without
 * Redis the endpoint still answers (the API's own limits and the audit trail remain).
 */
async function overLimit(key: string, cost: number, limit: number): Promise<boolean> {
  if (redis.status !== "ready") return false;
  const window = Math.floor(Date.now() / 1000 / RATE_WINDOW_SECONDS);
  const redisKey = `ledgerly:${config.APP_ENV}:mcp-rate:${key}:${window}`;
  try {
    const results = await redis.multi().incrby(redisKey, cost).expire(redisKey, RATE_WINDOW_SECONDS).exec();
    return Number(results?.[0]?.[1] ?? 0) > limit;
  } catch {
    return false;
  }
}

/**
 * The caller's address: the last X-Forwarded-For hop (the one the reverse proxy in front of the
 * backend appended, e.g. Coolify's Traefik), else the socket. Earlier hops are client-supplied.
 * ponytail: trusts one proxy hop; behind a chain of proxies, take the hop that chain appends.
 */
function clientAddress(c: Context<AppEnv>): string | null {
  const hops = c.req.header("x-forwarded-for")?.split(",");
  return hops?.at(-1)?.trim() || connectionIp(c);
}

/**
 * Arguments as stored in the audit: secret-looking fields masked, NUL dropped (jsonb rejects it), bounded.
 * Past the bound (a CSV import) the long strings go, so what the call was about (kind, fundId) stays.
 */
function auditArguments(value: unknown): McpAuditEntry["arguments"] {
  if (value === undefined) return undefined;
  const stringify = (maxString: number) =>
    JSON.stringify(value, (key, field) => {
      if (SECRET_KEY.test(key)) return "[redacted]";
      if (typeof field !== "string") return field;
      return field.length > maxString ? `[${field.length} characters]` : field.replaceAll("\u0000", "");
    });
  let text = stringify(Infinity);
  if (text === undefined) return undefined;
  if (text.length > AUDIT_ARGUMENTS_MAX_CHARS) text = stringify(200);
  return text.length > AUDIT_ARGUMENTS_MAX_CHARS ? { truncated: true, chars: text.length } : JSON.parse(text);
}

/** Refusal as JSON; 401s point the client at the OAuth metadata (RFC 9728), as MCP clients expect. */
type RefusalStatus = 401 | 403 | 405 | 413 | 429;

function refuse(c: Context<AppEnv>, reason: string, status: RefusalStatus, tokenSent = false) {
  const requestId = c.get("requestId");
  logger.warn("MCP request refused", { requestId, reason, ip: connectionIp(c), userAgent: header(c, "user-agent") });
  if (status === 401) {
    c.header(
      "WWW-Authenticate",
      `Bearer resource_metadata="${MCP_RESOURCE_METADATA}"${tokenSent ? ', error="invalid_token"' : ""}`,
    );
  }
  if (status === 405) c.header("Allow", "POST, DELETE");
  if (status === 429) c.header("Retry-After", String(RATE_WINDOW_SECONDS));
  const error = {
    401: "Unauthorized",
    403: "Forbidden",
    405: "Method Not Allowed",
    413: "Payload Too Large",
    429: "Too Many Requests",
  }[status];
  return c.json({ error, code: "MCP_REQUEST_REFUSED", reason, requestId }, status);
}

type Principal = {
  user: AuthUser & { banned?: boolean | null; mustChangePassword?: boolean | null };
  scopes: string[];
  enabled: boolean;
  /** Why the credential itself is no longer good (expired, revoked), if it isn't. */
  invalid: string | null;
  audit: Pick<McpAuditEntry, "tokenId" | "tokenName" | "tokenPrefix" | "authMethod" | "oauthClientId" | "clientName" | "clientVersion">;
  touch: (client?: { name?: string; version?: string }) => Promise<void>;
};

/** The scopes plus the `<area>:read` each `<area>:write` implies. */
const withImpliedReads = (scopes: readonly string[]) => [
  ...new Set(scopes.flatMap((scope) => (scope.endsWith(":write") ? [scope, scope.replace(/:write$/, ":read")] : [scope]))),
];

/** A personal MCP token (ledgerly_mcp_…) or an OAuth access token issued to an MCP client; null when unknown. */
async function authenticate(credential: string): Promise<Principal | null> {
  if (credential.startsWith("ledgerly_mcp_")) {
    if (!/^ledgerly_mcp_[A-Za-z0-9_-]{43}$/.test(credential)) return null;
    const token = await mcpTokenRepository.findBySecret(credential);
    if (!token) return null;
    return {
      user: token.user as Principal["user"],
      scopes: token.scopes,
      enabled: token.enabled,
      invalid: token.expiresAt.getTime() <= Date.now() ? "token_expired" : null,
      audit: {
        tokenId: token.id,
        tokenName: token.name,
        tokenPrefix: token.prefix,
        authMethod: "token",
        oauthClientId: null,
        clientName: token.clientName,
        clientVersion: token.clientVersion,
      },
      touch: (client) => mcpTokenRepository.touch(token, client),
    };
  }
  if (credential.length > 512) return null;
  const grant = await oauthGrantRepository.findAccessToken(credential);
  if (!grant?.user) return null;
  // The live consent bounds the token: narrowing or revoking it applies at once. Compared as
  // permissions, not strings: write includes read on both sides (a write grant narrowed to read keeps read).
  const consented = new Set(withImpliedReads(grant.consentScopes ?? []));
  return {
    user: grant.user as Principal["user"],
    scopes: withImpliedReads(grant.scopes).filter((scope) => consented.has(scope)),
    enabled: grant.enabled,
    invalid:
      grant.expiresAt.getTime() <= Date.now()
        ? "token_expired"
        : grant.consentScopes === null
          ? "grant_revoked"
          : grant.client.disabled
            ? "client_disabled"
            : null,
    audit: {
      tokenId: null,
      tokenName: grant.client.name ?? grant.clientId,
      tokenPrefix: null,
      authMethod: "oauth",
      oauthClientId: grant.clientId,
      clientName: null,
      clientVersion: null,
    },
    touch: async () => {},
  };
}

/** Name and version a client sent in `initialize`, bounded; anything else is ignored. */
function readClientInfo(messages: RpcMessage[]) {
  const info = messages.find((m) => m.method === "initialize")?.params?.clientInfo as Record<string, unknown> | undefined;
  const text = (value: unknown) => (typeof value === "string" && value ? value.slice(0, 100) : undefined);
  return info && typeof info === "object" ? { name: text(info.name), version: text(info.version) } : undefined;
}

/**
 * The MCP endpoint: authenticates the personal token or OAuth access token, runs the
 * request and writes one audit row per JSON-RPC message (and one per refused request
 * of a known credential) with the client, network and outcome details. Unknown
 * credentials have no owner to log against; they go to the server log only.
 */
export async function serveMcp(c: Context<AppEnv>) {
  const started = performance.now();
  if (connectionIp(c) && (await overLimit(`addr:${clientAddress(c)}`, 1, ADDRESS_LIMIT))) {
    return refuse(c, "rate_limited", 429);
  }
  // Browsers must come from Ledgerly itself (DNS rebinding); CLI and hosted clients send no Origin.
  const origin = c.req.header("origin");
  const foreignOrigin = Boolean(origin && origin !== FRONTEND_ORIGIN);
  const credential = c.req.header("Authorization")?.match(/^Bearer[ \t]+(\S+)$/i)?.[1];
  if (!credential) {
    if (foreignOrigin) return refuse(c, "origin_not_allowed", 403);
    // Stateless server: no server-initiated stream to open, so no standalone GET (spec allows 405).
    if (c.req.method === "GET") return refuse(c, "method_not_allowed", 405);
    return refuse(c, "missing_or_malformed_token", 401);
  }
  const principal = await authenticate(credential);
  if (!principal) return refuse(c, "unknown_token", 401, true);

  // From here every refusal has an owner, so it lands in their audit log too.
  type Refusal = [reason: string, status: RefusalStatus];
  let refusal: Refusal | null = foreignOrigin
    ? ["origin_not_allowed", 403]
    : c.req.method === "GET"
      ? ["method_not_allowed", 405]
      : principal.invalid
        ? [principal.invalid, 401]
        : !principal.enabled
          ? ["mcp_disabled", 403]
          : principal.user.banned || principal.user.mustChangePassword
            ? ["user_blocked", 403]
            : null;

  // Read once, only for a good credential, and in bytes: a chunked body has no length to check upfront.
  let parsed: unknown;
  let messages: RpcMessage[] = [];
  if (!refusal && c.req.method === "POST") {
    const declared = Number(c.req.header("content-length") ?? 0);
    const text = declared > MAX_BODY_BYTES ? null : await readCapped(c.req.raw);
    if (text === null) refusal = ["payload_too_large", 413];
    else {
      parsed = parseJson(text);
      messages = readMessages(parsed);
      if (messages.length > MAX_BATCH) refusal = ["batch_too_large", 413];
      else if (await overLimit(`user:${principal.user.id}`, Math.max(1, messages.length), USER_MESSAGE_LIMIT)) {
        refusal = ["rate_limited", 429];
      }
    }
  }
  const clientInfo = readClientInfo(messages);

  const response = refusal
    ? refuse(c, refusal[0], refusal[1], refusal[1] === 401)
    : await handleMcpRequest(c.req.raw, { user: principal.user as AuthUser, scopes: principal.scopes }, parsed);
  const outcomes = refusal ? new Map<string, RpcOutcome>() : await readOutcomes(response);
  const shared = {
    userId: principal.user.id,
    ...principal.audit,
    httpStatus: response.status,
    durationMs: Math.round(performance.now() - started),
    ip: connectionIp(c),
    forwardedFor: header(c, "x-forwarded-for"),
    userAgent: header(c, "user-agent"),
    origin: header(c, "origin"),
    protocolVersion: header(c, "mcp-protocol-version"),
    clientName: clientInfo?.name ?? principal.audit.clientName,
    clientVersion: clientInfo?.version ?? principal.audit.clientVersion,
  };
  const audited = refusal?.[0] === "batch_too_large" || !messages.length ? [{ method: `HTTP ${c.req.method}` }] : messages;
  const version = shared.protocolVersion;
  // Clients of a newer protocol (2026-07-28) probe with server/discover first; the SDK answers
  // 400 "Unsupported protocol version", which per spec makes them fall back to initialize. Any other
  // 400 (a malformed message) is still a failure.
  const versionRefused =
    !refusal &&
    response.status === 400 &&
    !!version &&
    version > LATEST_PROTOCOL_VERSION && // versions are dates
    (await response.clone().text()).includes("Unsupported protocol version");
  const entries: McpAuditEntry[] = audited.map((message) => {
    const isCall = message.method === "tools/call";
    const toolName = isCall ? String(message.params?.name ?? "").slice(0, 100) || null : null;
    const tool = toolName ? resolveTool(toolName)?.tool : undefined;
    const outcome = message.id == null ? undefined : outcomes.get(String(message.id));
    const outOfScope = tool !== undefined && !allows(principal.scopes, tool);
    const negotiated = versionRefused && message.method === "server/discover";
    const failed = !negotiated && (outcome?.error !== undefined || response.status >= 400);
    return {
      ...shared,
      method: String(message.method ?? "unknown").slice(0, 100),
      rpcId: message.id == null ? null : String(message.id).slice(0, 100),
      toolName,
      area: tool?.area ?? null,
      level: tool?.level ?? null,
      arguments: auditArguments(isCall ? message.params?.arguments : message.params),
      outcome: refusal || outOfScope ? "denied" : failed ? "error" : "ok",
      error: negotiated
        ? null
        : (refusal?.[0] ?? outcome?.error ?? (response.status >= 400 ? `HTTP ${response.status}` : null)),
      responseBytes: outcome?.bytes ?? null,
    };
  });
  // Bookkeeping, side by side; neither may fail the answer the tool already produced.
  const logFailure = (what: string) => (error: unknown) =>
    logger.error(`MCP ${what} failed`, { requestId: c.get("requestId"), error: String(error) });
  await Promise.all([
    response.ok ? principal.touch(clientInfo).catch(logFailure("token touch")) : null,
    // A row the database refuses (odd JSON, a token revoked meanwhile) is kept without those details.
    mcpAuditLogRepository
      .record(entries)
      .catch(() => mcpAuditLogRepository.record(entries.map((entry) => ({ ...entry, arguments: undefined, tokenId: null }))))
      .catch(logFailure("audit log write")),
  ]);
  return response;
}
