import type { Prisma } from "@prisma/client";
import { prisma } from "../core/db.ts";

export type McpAuditEntry = Omit<Prisma.McpAuditLogUncheckedCreateInput, "id" | "createdAt">;

export const mcpAuditLogRepository = {
  record(entries: McpAuditEntry[]) {
    return prisma.mcpAuditLog.createMany({ data: entries });
  },

  /** Newest first, owner-scoped, optionally one token or one outcome. */
  async list(userId: string, filters: { tokenId?: string; outcome?: string; limit: number; offset: number }) {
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
