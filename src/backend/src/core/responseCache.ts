import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { Context, Next } from "hono";
import { config } from "./config.ts";
import { logger } from "./logger.ts";
import { redis } from "./redis.ts";

// Read-through cache for authenticated GET responses. PostgreSQL stays the source of truth.
// Every Prisma query reports here (core/db.ts): a cached response records the version of each
// table it read, and a write bumps the version of the tables it touched, for its user when the
// table has a userId column, so it invalidates only the responses built from them. A global
// generation (deploy, worker job, cron run, raw write, Redis back online) still drops everything.
// A read served from another Redis cache (quotes, FX) names its tables with trackRead().
// Versions never expire: like the BullMQ queues on this Redis, they need maxmemory-policy noeviction.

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

// Writes made while Redis was unreachable could not bump their versions, so
// drop everything once it is back rather than serve those entries until TTL.
const globalForCache = globalThis as unknown as { responseCacheReadyListener?: boolean };
if (!globalForCache.responseCacheReadyListener) {
  redis.on("ready", () => void redis.incr(GENERATION_KEY).catch(() => undefined));
  globalForCache.responseCacheReadyListener = true;
}

interface Entry {
  status: number;
  body: string;
  /** Version of every table the response was built from, read before the handler ran. */
  versions: Record<string, string | null>;
}

/** What the current request has read and written, kept across its async calls. */
interface CacheScope {
  userId?: string;
  /** Tables read while a cacheable GET runs; "*" when a raw query hides them. */
  reads?: Set<string>;
  written: Set<string>;
}
const scopes = new AsyncLocalStorage<CacheScope>();

const MODELS = Prisma.dmmf.datamodel.models;
/** Relation field name -> target model, per model. */
const RELATIONS = new Map(
  MODELS.map((m) => [m.name, new Map(m.fields.filter((f) => f.kind === "object").map((f) => [f.name, f.type]))]),
);
/** Tables whose rows belong to one user: their versions are kept per user. */
const OWNED = new Set(MODELS.filter((m) => m.fields.some((f) => f.name === "userId")).map((m) => m.name));

const READ_OPERATIONS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
]);

function versionKey(model: string, userId?: string) {
  return userId ? `${PREFIX}:v:${model}:${userId}` : `${PREFIX}:v:${model}`;
}

/** The key a write to `model` bumps: the user's own for an owned table, else the shared one. */
function writeKey(model: string, userId?: string) {
  return versionKey(model, userId && OWNED.has(model) ? userId : undefined);
}

/** The version keys a response reading `model` depends on. */
function readKeys(model: string, userId: string) {
  return OWNED.has(model) ? [versionKey(model), versionKey(model, userId)] : [versionKey(model)];
}

/** Every key a response of this user can depend on, so a miss can read them before its handler. */
function candidateKeys(userId: string) {
  return [GENERATION_KEY, ...MODELS.flatMap((m) => readKeys(m.name, userId))];
}

/** Scalar field names per model, to tell a foreign key (`category` + `categoryId`) apart. */
const SCALARS = new Map(MODELS.map((m) => [m.name, new Set(m.fields.filter((f) => f.kind !== "object").map((f) => f.name))]));

/**
 * `{ connect }` / `{ disconnect }` on a relation whose key this row holds (`user` with `userId`)
 * only sets that column: the related table is not written.
 */
function setsOwnForeignKey(model: string, key: string, value: unknown): boolean {
  if (!SCALARS.get(model)?.has(`${key}Id`) || !value || typeof value !== "object") return false;
  return Object.keys(value).every((op) => op === "connect" || op === "disconnect");
}

/** `model` plus every relation its query arguments name (include, select, where, nested writes). */
function modelsIn(model: string, args: unknown, into = new Set<string>()): Set<string> {
  into.add(model);
  if (!args || typeof args !== "object") return into;
  for (const [key, value] of Object.entries(args)) {
    const target = RELATIONS.get(model)?.get(key);
    // Prisma ignores undefined fields.
    if (value === undefined || (target && setsOwnForeignKey(model, key, value))) continue;
    modelsIn(target ?? model, value, into);
  }
  return into;
}

/**
 * Adds the tables a delete may reach through ON DELETE CASCADE / SET NULL. The runtime schema has
 * no onDelete, so this over-approximates: every related table, transitively.
 */
function withDependents(root: string, models: Set<string>) {
  const queue = [...models];
  for (const model of queue) {
    // A row's owner is never deleted with it: going through User would reach every table.
    if (model === "User" && root !== "User") continue;
    for (const target of RELATIONS.get(model)?.values() ?? []) {
      if (!models.has(target)) queue.push(target), models.add(target);
    }
  }
}

/** Whether `args` contains `key` at any depth (a nested `delete` in an update). */
function hasKey(args: unknown, key: string): boolean {
  if (!args || typeof args !== "object") return false;
  return Object.entries(args).some(([k, value]) => k === key || hasKey(value, key));
}

/** Whether `args` names a userId other than `userId` (an admin writing another user's rows). */
function namesOtherUser(args: unknown, userId: string): boolean {
  if (!args || typeof args !== "object") return false;
  return Object.entries(args).some(([key, value]) =>
    key === "userId" && typeof value === "string" ? value !== userId : namesOtherUser(value, userId),
  );
}

/** `upsert` with an empty `update` is a get-or-create (settings rows): a read, not a change. */
function isGetOrCreate(operation: string, args: unknown): boolean {
  const update = (args as { update?: object } | undefined)?.update;
  return operation === "upsert" && !!update && Object.keys(update).length === 0;
}

/** The SQL text of `$queryRaw` (a template: `{ strings }`) or `$queryRawUnsafe` (`[sql, ...values]`). */
function rawSql(args: unknown): string {
  if (Array.isArray(args)) return String(args[0] ?? "");
  const strings = (args as { strings?: unknown } | null)?.strings;
  return Array.isArray(strings) ? String(strings[0] ?? "") : "";
}

/**
 * Records a finished Prisma query: a read adds its tables to the cacheable GET in progress, a
 * write bumps the versions of the tables it touched. Called by core/db.ts for every query.
 */
export function trackQuery(model: string | undefined, operation: string, args: unknown): void {
  const scope = scopes.getStore();
  if (!model) {
    // Raw SQL names no model: a SELECT read (or lock) hides its tables, anything else may write any.
    if (/^\s*select\b/i.test(rawSql(args))) scope?.reads?.add("*");
    else {
      scope?.written.add(GENERATION_KEY);
      void bumpCacheGeneration();
    }
    return;
  }
  if (READ_OPERATIONS.has(operation) || isGetOrCreate(operation, args)) {
    if (scope?.reads) for (const read of modelsIn(model, args)) scope.reads.add(read);
    return;
  }
  // Only the written values name written tables: where, select and include are reads.
  const { data, create, update } = (args ?? {}) as Record<string, unknown>;
  const written = { data, create, update };
  const models = modelsIn(model, written);
  if (operation.startsWith("delete") || hasKey(written, "delete") || hasKey(written, "deleteMany")) {
    withDependents(model, models);
  }
  // Rows of an owned table written in a user's request are that user's (repositories scope every
  // write to the caller); anything else, or another user's id, bumps the version every user reads.
  const userId =
    scope?.userId && OWNED.has(model) && !namesOtherUser(args, scope.userId) ? scope.userId : undefined;
  const keys = [...models].map((m) => writeKey(m, userId));
  for (const key of keys) scope?.written.add(key);
  void bumpVersions(keys);
}

async function bumpVersions(keys: Iterable<string>): Promise<void> {
  const list = [...keys];
  if (list.length) await withinBudget(() => redis.pipeline(list.map((key) => ["incr", key])).exec());
}

/**
 * A read served from another Redis cache (latest quotes, FX rates) skips the
 * queries that would name its tables: the cache declares them, so writes still invalidate.
 */
export function trackRead(...models: Prisma.ModelName[]): void {
  const reads = scopes.getStore()?.reads;
  if (reads) for (const model of models) reads.add(model);
}

/** Marks the current request as made by `userId`: its writes to owned tables bump only their versions. */
export function setCacheUser(userId: string): void {
  const scope = scopes.getStore();
  if (scope) scope.userId = userId;
}

/**
 * Runs `work` with its own write set and, once it has finished (committed), bumps every version it
 * wrote again: a read between a write's bump and its COMMIT may have cached the old rows under the
 * new version. One HTTP request (api/app.ts) or one Prisma transaction (core/db.ts).
 */
export async function withCacheScope<T>(work: () => Promise<T>): Promise<T> {
  const outer = scopes.getStore();
  const scope: CacheScope = { userId: outer?.userId, reads: outer?.reads, written: new Set() };
  return scopes.run(scope, async () => {
    const result = await work();
    await bumpVersions(scope.written);
    return result;
  });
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

/** Invalidates every cached response: startup, worker jobs, cron runs and raw SQL writes. */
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
    const versions: unknown = entry.versions;
    const validVersions =
      !!versions &&
      typeof versions === "object" &&
      Object.values(versions).every((v) => v === null || typeof v === "string");
    return typeof entry.status === "number" && typeof entry.body === "string" && validVersions ? entry : null;
  } catch {
    return null;
  }
}

/** Whether every table version the entry was built from is still current. */
async function isCurrent(entry: Entry): Promise<boolean> {
  const keys = Object.keys(entry.versions);
  const now = await withinBudget(() => redis.mget(keys));
  return !!now && keys.every((key, i) => now[i] === entry.versions[key]);
}

/**
 * Serves a GET from the cache, or runs the handler and stores a 200 JSON
 * response. The key carries the user id, so entries never cross accounts.
 */
export async function serveCached(c: Context, next: Next, userId: string): Promise<Response | void> {
  const url = new URL(c.req.url);
  const digest = createHash("sha1").update(url.pathname + url.search).digest("hex");
  const key = `${PREFIX}:${userId}:${digest}`;

  const hit = parseEntry(await withinBudget(() => redis.get(key)));
  if (hit && (await isCurrent(hit))) {
    return c.body(hit.body, hit.status as 200, {
      "Content-Type": "application/json; charset=UTF-8",
      "X-Cache": "HIT",
    });
  }

  // Versions are read before the handler: a write landing while it runs leaves the entry stale-marked.
  const candidates = candidateKeys(userId);
  const before = await withinBudget(() => redis.mget(candidates));
  const scope = scopes.getStore();
  const reads = new Set<string>();
  if (scope) scope.reads = reads;
  try {
    await next();
  } finally {
    if (scope) scope.reads = undefined;
  }
  c.header("X-Cache", "MISS");
  if (!before || !scope || reads.has("*")) return;
  if (c.res.status !== 200 || !c.res.headers.get("Content-Type")?.includes("application/json")) return;
  const versions: Entry["versions"] = { [GENERATION_KEY]: before[0] };
  for (const model of reads) {
    for (const read of readKeys(model, userId)) versions[read] = before[candidates.indexOf(read)];
  }
  const entry: Entry = { status: 200, body: await c.res.clone().text(), versions };
  await withinBudget(() => redis.set(key, JSON.stringify(entry), "EX", RESPONSE_TTL_SECONDS));
}
