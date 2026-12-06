import { Hono } from "hono";
import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth, MCP_RESOURCE, OAUTH_ISSUER } from "../core/auth.ts";
import { MCP_SCOPES } from "../schemas/index.ts";

// OAuth discovery lives at the origin root, outside the /api base path.

const authServerMetadata = oauthProviderAuthServerMetadata(auth, {
  headers: { "Access-Control-Allow-Origin": "*" },
});

// RFC 9728: where clients learn which authorization server protects /api/mcp.
const protectedResource = () =>
  Response.json(
    {
      resource: MCP_RESOURCE,
      authorization_servers: [OAUTH_ISSUER],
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
