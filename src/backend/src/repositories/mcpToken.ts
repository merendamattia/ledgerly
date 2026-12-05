import { createHash, randomBytes } from "node:crypto";
import { prisma } from "../core/db.ts";

// MCP tokens: like the personal integration token, only the SHA-256 of the
// secret is stored and the full secret is returned once, at creation/rotation.

const TOKEN_PREFIX = "ledgerly_mcp_";
const DAY_MS = 86_400_000;
// lastUsedAt is a write, and every write invalidates the response cache:
// refresh it at most this often so reads through MCP stay cached.
const LAST_USED_RESOLUTION_MS = 3_600_000;

const metadataSelect = {
  id: true,
  name: true,
  prefix: true,
  suffix: true,
  scopes: true,
  expiresAt: true,
  lastUsedAt: true,
  clientName: true,
  clientVersion: true,
  createdAt: true,
} as const;

type MetadataRecord = {
  id: string;
  name: string;
  prefix: string;
  suffix: string;
  scopes: string[];
  expiresAt: Date;
  lastUsedAt: Date | null;
  clientName: string | null;
  clientVersion: string | null;
  createdAt: Date;
};

export type McpTokenMetadata = ReturnType<typeof toMetadata>;

function toMetadata(r: MetadataRecord) {
  return {
    id: r.id,
    name: r.name,
    prefix: r.prefix,
    suffix: r.suffix,
    scopes: r.scopes,
    expiresAt: r.expiresAt.toISOString(),
    expired: r.expiresAt.getTime() <= Date.now(),
    lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
    client: r.clientName ? [r.clientName, r.clientVersion].filter(Boolean).join(" ") : null,
    createdAt: r.createdAt.toISOString(),
  };
}

function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function newSecret() {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { token, tokenHash: hashSecret(token), prefix: token.slice(0, 16), suffix: token.slice(-4) };
}

export const mcpTokenRepository = {
  async list(userId: string) {
    const rows = await prisma.mcpToken.findMany({
      where: { userId },
      select: metadataSelect,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(toMetadata);
  },

  async create(userId: string, data: { name: string; scopes: string[]; expiresInDays: number }) {
    const { token, ...secret } = newSecret();
    const record = await prisma.mcpToken.create({
      data: {
        userId,
        name: data.name,
        scopes: data.scopes,
        expiresAt: new Date(Date.now() + data.expiresInDays * DAY_MS),
        ...secret,
      },
      select: metadataSelect,
    });
    return { token, metadata: toMetadata(record) };
  },

  async update(userId: string, id: string, data: { name?: string; scopes?: string[] }) {
    const owned = await prisma.mcpToken.findFirst({ where: { id, userId }, select: { id: true } });
    if (!owned) return null;
    return toMetadata(await prisma.mcpToken.update({ where: { id }, data, select: metadataSelect }));
  },

  /** New secret and a fresh expiry of the same length; name and scopes stay. */
  async rotate(userId: string, id: string) {
    const current = await prisma.mcpToken.findFirst({
      where: { id, userId },
      select: { createdAt: true, expiresAt: true },
    });
    if (!current) return null;
    const lifetime = current.expiresAt.getTime() - current.createdAt.getTime();
    const now = new Date();
    const { token, ...secret } = newSecret();
    const record = await prisma.mcpToken.update({
      where: { id },
      data: { ...secret, createdAt: now, expiresAt: new Date(now.getTime() + lifetime), lastUsedAt: null },
      select: metadataSelect,
    });
    return { token, metadata: toMetadata(record) };
  },

  async revoke(userId: string, id: string) {
    const { count } = await prisma.mcpToken.deleteMany({ where: { id, userId } });
    return count > 0;
  },

  /** The token, its owner and the owner's MCP switch; null when unknown. The caller checks expiry. */
  async findBySecret(secret: string) {
    const record = await prisma.mcpToken.findUnique({
      where: { tokenHash: hashSecret(secret) },
      select: {
        id: true,
        name: true,
        prefix: true,
        scopes: true,
        expiresAt: true,
        lastUsedAt: true,
        clientName: true,
        clientVersion: true,
        user: true,
      },
    });
    if (!record) return null;
    const settings = await prisma.settings.findUnique({
      where: { userId: record.user.id },
      select: { mcpEnabled: true },
    });
    return { ...record, enabled: settings?.mcpEnabled ?? false };
  },

  /** Records use (at most hourly: each write invalidates the response cache) and the client, when it changed. */
  async touch(
    token: { id: string; lastUsedAt: Date | null; clientName: string | null; clientVersion: string | null },
    client?: { name?: string; version?: string },
  ) {
    const stale = !token.lastUsedAt || Date.now() - token.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS;
    const newClient =
      client && (client.name !== token.clientName || client.version !== token.clientVersion);
    if (!stale && !newClient) return;
    await prisma.mcpToken.update({
      where: { id: token.id },
      data: {
        lastUsedAt: new Date(),
        ...(newClient ? { clientName: client?.name ?? null, clientVersion: client?.version ?? null } : {}),
      },
    });
  },
};
