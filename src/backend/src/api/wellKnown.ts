import { Hono } from "hono";
import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "../core/auth.ts";
import { config } from "../core/config.ts";
import { MCP_SCOPES } from "../schemas/index.ts";

// OAuth discovery lives at the origin root, outside the /api base path.
const origin = new URL(config.BETTER_AUTH_URL).origin;
export const MCP_RESOURCE = `${origin}/api/mcp`;
export const MCP_RESOURCE_METADATA = `${origin}/.well-known/oauth-protected-resource/api/mcp`;
const ISSUER = `${origin}/api/auth`;

const authServerMetadata = oauthProviderAuthServerMetadata(auth, {
  headers: { "Access-Control-Allow-Origin": "*" },
});

// RFC 9728: where clients learn which authorization server protects /api/mcp.
const protectedResource = () =>
  Response.json(
    {
      resource: MCP_RESOURCE,
      authorization_servers: [ISSUER],
      scopes_supported: [...MCP_SCOPES, "offline_access"],
      bearer_methods_supported: ["header"],
      resource_name: "Ledgerly",
    },
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );

export const wellKnownRoutes = new Hono()
  .get("/.well-known/oauth-protected-resource", protectedResource)
  .get("/.well-known/oauth-protected-resource/api/mcp", protectedResource)
  // RFC 8414 path-suffixed form for the /api/auth issuer, plus the root form some clients try first.
  .get("/.well-known/oauth-authorization-server/api/auth", (c) => authServerMetadata(c.req.raw))
  .get("/.well-known/oauth-authorization-server", (c) => authServerMetadata(c.req.raw));
