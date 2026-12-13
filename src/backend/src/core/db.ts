import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "./config.ts";
import { trackQuery, withCacheScope } from "./responseCache.ts";

// Single Prisma client instance, reused across hot reloads in development.
// Prisma 7 connects through a driver adapter (pg) instead of a schema-level URL.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const adapter = new PrismaPg({ connectionString: config.DATABASE_URL });

const base =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "production" ? ["error"] : ["warn", "error"],
  });

// Every query, whoever makes it (route, worker, cron, script), reports to the response cache: reads
// record what a cached GET depends on, writes invalidate it, so no writer can forget to.
const extended = base.$extends({
  query: {
    async $allOperations({ model, operation, args, query }) {
      const result = await query(args);
      trackQuery(model, operation, args);
      return result;
    },
  },
});

// Inside a transaction a write's bump lands before COMMIT: the transaction bumps its writes again
// once it has committed.
export const prisma = new Proxy(extended, {
  get(target, property) {
    if (property !== "$transaction") return Reflect.get(target, property);
    return (...args: Parameters<typeof target.$transaction>) =>
      withCacheScope(() => (target.$transaction as (...a: unknown[]) => Promise<unknown>)(...args));
  },
}) as typeof extended;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = base;
}

/** The `tx` client an interactive `prisma.$transaction(async (tx) => …)` callback receives. */
export type TransactionClient = Parameters<
  Extract<Parameters<typeof prisma.$transaction>[0], (...args: never[]) => unknown>
>[0];
