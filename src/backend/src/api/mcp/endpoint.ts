import type { Context } from "hono";
import { getConnInfo } from "hono/bun";
import { logger } from "../../core/logger.ts";
import { mcpAuditLogRepository, type McpAuditEntry } from "../../repositories/mcpAuditLog.ts";
import { config } from "../../core/config.ts";
import { mcpTokenRepository } from "../../repositories/mcpToken.ts";
import { oauthGrantRepository } from "../../repositories/oauthGrant.ts";
import { MCP_SCOPES } from "../../schemas/index.ts";
import { MCP_RESOURCE_METADATA } from "../wellKnown.ts";
import type { AppEnv, AuthUser } from "../types.ts";
import { handleMcpRequest } from "./server.ts";
import { MCP_TOOLS, allows } from "./tools.ts";

type RpcMessage = { id?: string | number | null; method?: string; params?: Record<string, unknown> };
type RpcOutcome = { error?: string; bytes: number };

const MAX_BODY_BYTES = 1_048_576;
const MAX_BATCH = 50;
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

/** The JSON-RPC messages of a POST body (one or a batch); none when it isn't JSON. */
function readMessages(text: string): RpcMessage[] {
  try {
    const body = JSON.parse(text) as RpcMessage | RpcMessage[];
    return (Array.isArray(body) ? body : [body]).filter((m) => m && typeof m === "object");
  } catch {
    return [];
  }
}

/** Per JSON-RPC id: the protocol or tool error, and the size of what went back. */
async function readOutcomes(response: Response): Promise<Map<string, RpcOutcome>> {
  const outcomes = new Map<string, RpcOutcome>();
  if (!response.headers.get("content-type")?.includes("application/json")) return outcomes;
  try {
    const body = (await response.clone().json()) as unknown;
    for (const message of (Array.isArray(body) ? body : [body]) as Record<string, any>[]) {
      if (message?.id === undefined || message.id === null) continue;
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

/** Refusal as JSON; 401s point the client at the OAuth metadata (RFC 9728), as MCP clients expect. */
function refuse(c: Context<AppEnv>, reason: string, status: 401 | 403 | 405 | 413, tokenSent = false) {
  const requestId = c.get("requestId");
  logger.warn("MCP request refused", { requestId, reason, ip: connectionIp(c), userAgent: header(c, "user-agent") });
  if (status === 401) {
    c.header(
      "WWW-Authenticate",
      `Bearer resource_metadata="${MCP_RESOURCE_METADATA}"${tokenSent ? ', error="invalid_token"' : ""}`,
    );
  }
  if (status === 405) c.header("Allow", "POST, DELETE");
  const error = { 401: "Unauthorized", 403: "Forbidden", 405: "Method Not Allowed", 413: "Payload Too Large" }[status];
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
  // The live consent bounds the token: narrowing or revoking it in Settings applies at once.
  const consented = new Set(grant.consentScopes ?? []);
  return {
    user: grant.user as Principal["user"],
    scopes: grant.scopes.filter((scope) => consented.has(scope) && (MCP_SCOPES as readonly string[]).includes(scope)),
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
  // Browsers must come from Ledgerly itself (DNS rebinding); CLI and hosted clients send no Origin.
  const origin = c.req.header("origin");
  if (origin && origin !== FRONTEND_ORIGIN) return refuse(c, "origin_not_allowed", 403);
  // Stateless server: no server-initiated stream to open, so no standalone GET (spec allows 405).
  if (c.req.method === "GET") return refuse(c, "method_not_allowed", 405);

  const credential = c.req.header("Authorization")?.match(/^Bearer[ \t]+(\S+)$/i)?.[1];
  if (!credential) return refuse(c, "missing_or_malformed_token", 401);
  const principal = await authenticate(credential);
  if (!principal) return refuse(c, "unknown_token", 401, true);

  const denial: [string, 401 | 403 | 413] | null = principal.invalid
    ? [principal.invalid, 401]
    : !principal.enabled
      ? ["mcp_disabled", 403]
      : principal.user.banned || principal.user.mustChangePassword
        ? ["user_blocked", 403]
        : Number(c.req.header("content-length") ?? 0) > MAX_BODY_BYTES
          ? ["payload_too_large", 413]
          : null;

  // Read only once the credential is good, and in bytes (a chunked body has no length to check upfront).
  const bodyText = denial || c.req.method !== "POST" ? "" : await readCapped(c.req.raw.clone());
  const tooLarge = bodyText === null;
  const messages = tooLarge ? [] : readMessages(bodyText);
  const clientInfo = readClientInfo(messages);

  let response: Response;
  const batchTooLarge = !denial && messages.length > MAX_BATCH;
  if (denial || tooLarge || batchTooLarge) {
    response = denial
      ? refuse(c, denial[0], denial[1], true)
      : refuse(c, tooLarge ? "payload_too_large" : "batch_too_large", 413);
  } else {
    response = await handleMcpRequest(c.req.raw, { user: principal.user as AuthUser, scopes: principal.scopes });
    if (response.ok) await principal.touch(clientInfo);
  }

  const outcomes = denial || tooLarge || batchTooLarge ? new Map<string, RpcOutcome>() : await readOutcomes(response);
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
  const refusal = denial?.[0] ?? (tooLarge ? "payload_too_large" : batchTooLarge ? "batch_too_large" : null);
  const audited = batchTooLarge || !messages.length ? [{ method: `HTTP ${c.req.method}` }] : messages;
  const entries: McpAuditEntry[] = audited.map((message) => {
    const isCall = message.method === "tools/call";
    const toolName = isCall ? String(message.params?.name ?? "").slice(0, 100) || null : null;
    const tool = toolName ? MCP_TOOLS.find((t) => t.name === toolName) : undefined;
    const outcome = message.id === undefined || message.id === null ? undefined : outcomes.get(String(message.id));
    const outOfScope = tool !== undefined && !allows(principal.scopes, tool);
    const failed = outcome?.error !== undefined || response.status >= 400;
    return {
      ...shared,
      method: String(message.method ?? "unknown").slice(0, 100),
      rpcId: message.id === undefined || message.id === null ? null : String(message.id).slice(0, 100),
      toolName,
      area: tool?.area ?? null,
      level: tool?.level ?? null,
      arguments: ((isCall ? message.params?.arguments : message.params) ?? undefined) as McpAuditEntry["arguments"],
      outcome: refusal || outOfScope ? "denied" : failed ? "error" : "ok",
      error: refusal ?? outcome?.error ?? (response.status >= 400 ? `HTTP ${response.status}` : null),
      responseBytes: outcome?.bytes ?? null,
    };
  });
  try {
    await mcpAuditLogRepository.record(entries);
  } catch (error) {
    logger.error("MCP audit log write failed", { requestId: c.get("requestId"), error: String(error) });
  }
  return response;
}
