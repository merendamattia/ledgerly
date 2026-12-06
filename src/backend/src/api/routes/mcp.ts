import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { NotFoundError } from "../../core/errors.ts";
import { mcpTokenRepository } from "../../repositories/mcpToken.ts";
import { mcpAuditLogRepository } from "../../repositories/mcpAuditLog.ts";
import { oauthGrantRepository } from "../../repositories/oauthGrant.ts";
import { createMcpTokenSchema, mcpAuditLogQuerySchema } from "../../schemas/index.ts";
import { serveMcp } from "../mcp/endpoint.ts";
import { requireAuth } from "../middlewares/auth.ts";
import type { AppEnv } from "../types.ts";

// The frontend MCP page manages tokens and apps with the session; the MCP endpoint
// itself ("/api/mcp", Streamable HTTP) authenticates with a token or an OAuth access token; /logs is its audit trail.
export const mcpRoutes = new Hono<AppEnv>()
  // The protocol endpoint authenticates the caller and audits every message itself.
  .on(["GET", "POST", "DELETE"], "/", serveMcp)
  // Everything else is the signed-in user's own management API, never cached (secrets, live state).
  .use("*", requireAuth, async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  })
  .get("/tokens", async (c) => c.json({ tokens: await mcpTokenRepository.list(c.get("user").id) }))
  .post("/tokens", zValidator("json", createMcpTokenSchema), async (c) =>
    c.json(await mcpTokenRepository.create(c.get("user").id, c.req.valid("json")), 201),
  )
  .post("/tokens/:id/rotate", async (c) => {
    const rotated = await mcpTokenRepository.rotate(c.get("user").id, c.req.param("id"));
    if (!rotated) throw new NotFoundError("MCP token not found");
    return c.json(rotated);
  })
  .delete("/tokens/:id", async (c) => {
    if (!(await mcpTokenRepository.revoke(c.get("user").id, c.req.param("id")))) {
      throw new NotFoundError("MCP token not found");
    }
    return c.json({ ok: true });
  })
  // Apps connected through OAuth (Claude, …): what each was granted, and revoking it with all its tokens.
  .get("/oauth-apps", async (c) => c.json({ apps: await oauthGrantRepository.listApps(c.get("user").id) }))
  .delete("/oauth-apps/:clientId", async (c) => {
    if (!(await oauthGrantRepository.revoke(c.get("user").id, c.req.param("clientId")))) {
      throw new NotFoundError("OAuth app not found");
    }
    return c.json({ ok: true });
  })
  .get("/logs", zValidator("query", mcpAuditLogQuerySchema), async (c) =>
    c.json(await mcpAuditLogRepository.list(c.get("user").id, c.req.valid("query"))),
  );
