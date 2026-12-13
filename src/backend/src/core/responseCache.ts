import { createHash } from "node:crypto";
import type { Context, Next } from "hono";
import { config } from "./config.ts";
import { logger } from "./logger.ts";
import { redis } from "./redis.ts";

// Read-through cache for authenticated GET responses. PostgreSQL stays the
// source of truth: every entry is keyed by a generation number, and any write
// (HTTP mutation, worker job, cron run, deploy) bumps it, so the next read
// misses and recomputes. Stale entries are never deleted, they just expire.
// ponytail: one global generation, every write invalidates every user; switch
// to per-user generations if many users write concurrently.

const PREFIX = `ledgerly:${config.APP_ENV}:resp`;
const GENERATION_KEY = `${PREFIX}:gen`;
export const RESPONSE_TTL_SECONDS = 300;
// A slow or reconnecting Redis must cost a read at most this much.
const REDIS_BUDGET_MS = 150;

// Live job state, admin tools and secrets are read fresh every time.
const UNCACHED = [
  "/api/mcp",
  "/api/analysis",
  "/api/cron",
  "/api/database",
  "/api/users",
  "/api/integrations",
  "/api/notifications/push",
  "/api/tickers/search",
  "/api/settings/release", // must change with the deploy, not after the TTL
];

// Tables only those uncached paths (or Better Auth itself) read: writing them leaves every cached
// response valid, so they don't bump the generation (core/db.ts). Keep in step with UNCACHED.
export const UNCACHED_MODELS: ReadonlySet<string> = new Set([
  "McpAuditLog", // /api/mcp/logs
  "McpToken", // /api/mcp/tokens, /api/mcp (lastUsedAt)
  "OauthClient", // Better Auth, /api/mcp/oauth-apps
  "OauthAccessToken",
  "OauthRefreshToken",
  "OauthConsent",
  "Session", // Better Auth
  "Verification",
]);

// Writes made while Redis was unreachable could not bump the generation, so
// drop everything once it is back rather than serve those entries until TTL.
const globalForCache = globalThis as unknown as { responseCacheReadyListener?: boolean };
if (!globalForCache.responseCacheReadyListener) {
  redis.on("ready", () => void redis.incr(GENERATION_KEY).catch(() => undefined));
  globalForCache.responseCacheReadyListener = true;
}

interface Entry {
  status: number;
  body: string;
}

/** Runs a Redis command, or returns null when Redis is down or too slow. */
async function withinBudget<T>(command: () => Promise<T>): Promise<T | null> {
  if (redis.status !== "ready") return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      command(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), REDIS_BUDGET_MS);
      }),
    ]);
  } catch (error) {
    logger.warn("Response cache skipped", { error: String(error) });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Invalidates every cached response. Call after a write has committed. */
export async function bumpCacheGeneration(): Promise<void> {
  await withinBudget(() => redis.incr(GENERATION_KEY));
}

export function isCacheable(c: Context): boolean {
  return c.req.method === "GET" && !UNCACHED.some((path) => c.req.path.startsWith(path));
}

function parseEntry(raw: string | null): Entry | null {
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw) as Entry;
    return typeof entry.status === "number" && typeof entry.body === "string" ? entry : null;
  } catch {
    return null;
  }
}

/**
 * Serves a GET from the cache, or runs the handler and stores a 200 JSON
 * response. The key carries the user id, so entries never cross accounts.
 */
export async function serveCached(c: Context, next: Next, userId: string): Promise<Response | void> {
  const generation = (await withinBudget(() => redis.get(GENERATION_KEY))) ?? "0";
  const url = new URL(c.req.url);
  const digest = createHash("sha1").update(url.pathname + url.search).digest("hex");
  const key = `${PREFIX}:${generation}:${userId}:${digest}`;

  const hit = parseEntry(await withinBudget(() => redis.get(key)));
  if (hit) {
    return c.body(hit.body, hit.status as 200, {
      "Content-Type": "application/json; charset=UTF-8",
      "X-Cache": "HIT",
    });
  }

  await next();
  c.header("X-Cache", "MISS");
  if (c.res.status !== 200 || !c.res.headers.get("Content-Type")?.includes("application/json")) return;
  const body = await c.res.clone().text();
  const entry: Entry = { status: 200, body };
  await withinBudget(() => redis.set(key, JSON.stringify(entry), "EX", RESPONSE_TTL_SECONDS));
}
