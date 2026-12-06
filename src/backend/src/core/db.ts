import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "./config.ts";
import { bumpCacheGeneration, UNCACHED_MODELS } from "./responseCache.ts";

// Single Prisma client instance, reused across hot reloads in development.
// Prisma 7 connects through a driver adapter (pg) instead of a schema-level URL.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const adapter = new PrismaPg({ connectionString: config.DATABASE_URL });

const READ_OPERATIONS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "$queryRaw",
  "$queryRawUnsafe",
]);

/** `upsert` with an empty `update` is a get-or-create (settings rows): a read, not a change. */
function isGetOrCreate(operation: string, args: unknown): boolean {
  const update = (args as { update?: object } | undefined)?.update;
  return operation === "upsert" && !!update && Object.keys(update).length === 0;
}

const base =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "production" ? ["error"] : ["warn", "error"],
  });

// Every write, whoever makes it (route, worker, cron, script), invalidates the response cache,
// so no writer can forget to. The HTTP mutation middleware still bumps after the response too.
// $queryRaw counts as a read: a raw write through it (INSERT … RETURNING in financialForecast) must
// sit behind a POST or a worker job, which bump anyway, or call bumpCacheGeneration() itself.
const extended = base.$extends({
  query: {
    async $allOperations({ model, operation, args, query }) {
      const result = await query(args);
      // Audit rows, tokens and sessions are never served from the cache: writing them (every MCP call,
      // every sign-in or OAuth refresh) must not flush every cached page.
      if (model && UNCACHED_MODELS.has(model)) return result;
      if (!READ_OPERATIONS.has(operation) && !isGetOrCreate(operation, args)) void bumpCacheGeneration();
      return result;
    },
  },
});

// Inside a transaction the bump above lands before COMMIT, and a read in that gap can cache the
// old rows under the new generation. Bump once more when the transaction has committed.
export const prisma = new Proxy(extended, {
  get(target, property) {
    if (property !== "$transaction") return Reflect.get(target, property);
    return async (...args: Parameters<typeof target.$transaction>) => {
      const result = await (target.$transaction as (...a: unknown[]) => Promise<unknown>)(...args);
      await bumpCacheGeneration();
      return result;
    };
  },
}) as typeof extended;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = base;
}

/** The `tx` client an interactive `prisma.$transaction(async (tx) => …)` callback receives. */
export type TransactionClient = Parameters<
  Extract<Parameters<typeof prisma.$transaction>[0], (...args: never[]) => unknown>
>[0];
