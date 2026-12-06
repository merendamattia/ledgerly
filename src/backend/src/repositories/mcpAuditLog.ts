import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { config } from "../core/config.ts";
import { prisma } from "../core/db.ts";
import { redis } from "../core/redis.ts";
import type { mcpAuditLogQuerySchema } from "../schemas/index.ts";

export type McpAuditEntry = Omit<Prisma.McpAuditLogUncheckedCreateInput, "id" | "createdAt">;

/** Audit rows older than this are dropped when the same user next calls the MCP endpoint. */
const MCP_AUDIT_RETENTION_DAYS = 90;

/** Whether this user's daily prune is due (claims it); without Redis, every write prunes. */
async function pruneDue(userId: string): Promise<boolean> {
  if (redis.status !== "ready") return true;
  const key = `ledgerly:${config.APP_ENV}:mcp-audit-pruned:${userId}`;
  return (await redis.set(key, "1", "EX", 86_400, "NX").catch(() => "OK")) === "OK";
}

export const mcpAuditLogRepository = {
  // ponytail: prune on write (indexed userId+createdAt range), no cron job; a user who stops
  // calling keeps their last 90 days until the account is deleted (rows cascade). At most once a
  // day per user (a Redis marker), so a burst of tool calls costs one insert each, not two statements.
  async record(entries: McpAuditEntry[]) {
    const userIds = [...new Set(entries.map((entry) => entry.userId))];
    await prisma.mcpAuditLog.createMany({ data: entries });
    const due = await Promise.all(userIds.map((userId) => pruneDue(userId)));
    const pruned = userIds.filter((_, index) => due[index]);
    if (!pruned.length) return;
    const cutoff = new Date(Date.now() - MCP_AUDIT_RETENTION_DAYS * 86_400_000);
    await prisma.mcpAuditLog
      .deleteMany({ where: { userId: { in: pruned }, createdAt: { lt: cutoff } } })
      .catch(() => undefined); // retried tomorrow; never fails the call that triggered it
  },

  /** Newest first, owner-scoped, optionally one token or one outcome. */
  async list(userId: string, filters: z.infer<typeof mcpAuditLogQuerySchema>) {
    const where: Prisma.McpAuditLogWhereInput = {
      userId,
      ...(filters.tokenId ? { tokenId: filters.tokenId } : {}),
      ...(filters.outcome ? { outcome: filters.outcome } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.mcpAuditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: filters.limit,
        skip: filters.offset,
      }),
      prisma.mcpAuditLog.count({ where }),
    ]);
    return { items, total };
  },
};
