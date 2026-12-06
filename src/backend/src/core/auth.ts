import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin } from "better-auth/plugins";
import { oauthProvider } from "@better-auth/oauth-provider";
import { MCP_SCOPES } from "../schemas/index.ts";
import { prisma } from "./db.ts";
import { config } from "./config.ts";

// The MCP endpoint is the OAuth resource (RFC 8707) and Better Auth the issuer, both on the backend origin.
const BACKEND_ORIGIN = new URL(config.BETTER_AUTH_URL).origin;
export const MCP_RESOURCE = `${BACKEND_ORIGIN}/api/mcp`;
export const OAUTH_ISSUER = `${BACKEND_ORIGIN}/api/auth`;
export const MCP_RESOURCE_METADATA = `${BACKEND_ORIGIN}/.well-known/oauth-protected-resource/api/mcp`;

// Better Auth instance (email/password, Prisma adapter). Public registration is
// disabled; the bootstrap path and the admin-only users route use Better Auth's
// server-side account-management APIs instead.
export const auth = betterAuth({
  appName: "Ledgerly",
  secret: config.BETTER_AUTH_SECRET,
  baseURL: config.BETTER_AUTH_URL,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
  },
  user: {
    additionalFields: {
      mustChangePassword: {
        type: "boolean",
        defaultValue: false,
        input: false,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => ({
          data: { ...user, mustChangePassword: true },
        }),
      },
    },
  },
  plugins: [
    admin(),
    // OAuth 2.1 for MCP clients (claude.ai connectors, Claude Code): dynamic registration of public
    // clients with PKCE, a Ledgerly consent page where the user picks the scopes, opaque access
    // tokens (stored hashed) that /api/mcp looks up itself. Scopes are the MCP token scopes.
    oauthProvider({
      loginPage: `${config.FRONTEND_URL}/login`,
      consentPage: `${config.FRONTEND_URL}/oauth/consent`,
      scopes: ["offline_access", ...MCP_SCOPES],
      disableJwtPlugin: true,
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      // A client that asks for nothing gets everything offered; the consent page narrows it.
      clientRegistrationDefaultScopes: ["offline_access", ...MCP_SCOPES],
      // MCP clients send RFC 8707 `resource` = the MCP endpoint (as discovery advertises it).
      validAudiences: [MCP_RESOURCE, OAUTH_ISSUER],
      accessTokenExpiresIn: 3600,
      refreshTokenExpiresIn: 30 * 86_400,
    }),
  ],
  trustedOrigins: [config.FRONTEND_URL],
  advanced: {
    useSecureCookies: process.env.NODE_ENV === "production",
  },
});

export type Session = typeof auth.$Infer.Session;
