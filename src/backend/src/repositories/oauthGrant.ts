import { createHash } from "node:crypto";
import { prisma } from "../core/db.ts";

// OAuth grants issued by @better-auth/oauth-provider to MCP clients. The plugin stores
// access tokens as base64url(SHA-256(token)); /api/mcp looks them up here directly.
const hashToken = (token: string) => createHash("sha256").update(token).digest("base64url");

export const oauthGrantRepository = {
  /** An access token with its client, owner, the owner's current consent scopes and MCP switch. */
  async findAccessToken(token: string) {
    const row = await prisma.oauthAccessToken.findUnique({
      where: { token: hashToken(token) },
      include: { client: { select: { clientId: true, name: true, disabled: true } }, user: true },
    });
    if (!row?.user) return null;
    const [consent, settings] = await Promise.all([
      prisma.oauthConsent.findUnique({ where: { userId_clientId: { userId: row.user.id, clientId: row.clientId } }, select: { scopes: true } }),
      prisma.settings.findUnique({ where: { userId: row.user.id }, select: { mcpEnabled: true } }),
    ]);
    return { ...row, consentScopes: consent?.scopes ?? null, enabled: settings?.mcpEnabled ?? false };
  },

  /** Apps the user authorized, with the scopes granted and the latest token. */
  async listApps(userId: string) {
    const consents = await prisma.oauthConsent.findMany({
      where: { userId },
      include: { client: { select: { clientId: true, name: true, uri: true, redirectUris: true } } },
      orderBy: { createdAt: "desc" },
    });
    return Promise.all(
      consents.map(async (consent) => {
        const latest = await prisma.oauthAccessToken.findFirst({
          where: { userId, clientId: consent.clientId },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        });
        return {
          clientId: consent.clientId,
          name: consent.client.name ?? consent.clientId,
          uri: consent.client.uri,
          redirectUris: consent.client.redirectUris,
          scopes: consent.scopes,
          authorizedAt: consent.createdAt?.toISOString() ?? null,
          lastTokenAt: latest?.createdAt?.toISOString() ?? null,
        };
      }),
    );
  },

  /**
   * Revokes an app at once: its consent, every access and refresh token it holds for the user,
   * and authorization codes not yet exchanged (the plugin keeps them in `verification` for 10 minutes).
   */
  async revoke(userId: string, clientId: string) {
    const [, , , consents] = await prisma.$transaction([
      prisma.oauthAccessToken.deleteMany({ where: { userId, clientId } }),
      prisma.oauthRefreshToken.deleteMany({ where: { userId, clientId } }),
      prisma.verification.deleteMany({
        where: {
          AND: [
            { value: { contains: '"type":"authorization_code"' } },
            { value: { contains: `"userId":"${userId}"` } },
            { value: { contains: clientId } },
          ],
        },
      }),
      prisma.oauthConsent.deleteMany({ where: { userId, clientId } }),
    ]);
    return consents.count > 0;
  },
};
