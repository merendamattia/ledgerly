import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "../core/db.ts";
import type { mcpAuditLogQuerySchema } from "../schemas/index.ts";

export type McpAuditEntry = Omit<Prisma.McpAuditLogUncheckedCreateInput, "id" | "createdAt">;

/** Audit rows older than this are dropped when the same user next calls the MCP endpoint. */
const MCP_AUDIT_RETENTION_DAYS = 90;

export const mcpAuditLogRepository = {
  // ponytail: prune on write (indexed userId+createdAt range), no cron job; a user who stops
  // calling keeps their last 90 days until the account is deleted (rows cascade).
  async record(entries: McpAuditEntry[]) {
    const cutoff = new Date(Date.now() - MCP_AUDIT_RETENTION_DAYS * 86_400_000);
    const userIds = [...new Set(entries.map((entry) => entry.userId))];
    // Independent statements (new rows are never past the cutoff): one round trip of latency, not two.
    await Promise.all([
      prisma.mcpAuditLog.deleteMany({ where: { userId: { in: userIds }, createdAt: { lt: cutoff } } }),
      prisma.mcpAuditLog.createMany({ data: entries }),
    ]);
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
