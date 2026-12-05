import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { NotFoundError } from "../../core/errors.ts";
import { mcpTokenRepository } from "../../repositories/mcpToken.ts";
import { mcpAuditLogRepository } from "../../repositories/mcpAuditLog.ts";
import { oauthGrantRepository } from "../../repositories/oauthGrant.ts";
import { createMcpTokenSchema, mcpAuditLogQuerySchema, updateMcpTokenSchema } from "../../schemas/index.ts";
import { serveMcp } from "../mcp/endpoint.ts";
import { requireAuth } from "../middlewares/auth.ts";
import type { AppEnv } from "../types.ts";

// The frontend MCP page manages tokens and apps with the session; the MCP endpoint
// itself ("/api/mcp", Streamable HTTP) authenticates with a token or an OAuth access token; /logs is its audit trail.
export const mcpRoutes = new Hono<AppEnv>()
  .get("/tokens", requireAuth, async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json({ tokens: await mcpTokenRepository.list(c.get("user").id) });
  })
  .post("/tokens", requireAuth, zValidator("json", createMcpTokenSchema), async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await mcpTokenRepository.create(c.get("user").id, c.req.valid("json")), 201);
  })
  .put("/tokens/:id", requireAuth, zValidator("json", updateMcpTokenSchema), async (c) => {
    const token = await mcpTokenRepository.update(c.get("user").id, c.req.param("id"), c.req.valid("json"));
    if (!token) throw new NotFoundError("MCP token not found");
    return c.json(token);
  })
  .post("/tokens/:id/rotate", requireAuth, async (c) => {
    const rotated = await mcpTokenRepository.rotate(c.get("user").id, c.req.param("id"));
    if (!rotated) throw new NotFoundError("MCP token not found");
    c.header("Cache-Control", "no-store");
    return c.json(rotated);
  })
  .delete("/tokens/:id", requireAuth, async (c) => {
    if (!(await mcpTokenRepository.revoke(c.get("user").id, c.req.param("id")))) {
      throw new NotFoundError("MCP token not found");
    }
    return c.json({ ok: true });
  })
  // Apps connected through OAuth (Claude, …): what each was granted, and revoking it with all its tokens.
  .get("/oauth-apps", requireAuth, async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json({ apps: await oauthGrantRepository.listApps(c.get("user").id) });
  })
  .delete("/oauth-apps/:clientId", requireAuth, async (c) => {
    if (!(await oauthGrantRepository.revoke(c.get("user").id, c.req.param("clientId")))) {
      throw new NotFoundError("OAuth app not found");
    }
    return c.json({ ok: true });
  })
  .get("/logs", requireAuth, zValidator("query", mcpAuditLogQuerySchema), async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await mcpAuditLogRepository.list(c.get("user").id, c.req.valid("query")));
  })
  // The protocol endpoint authenticates the caller and audits every message itself.
  .on(["GET", "POST", "DELETE"], "/", serveMcp);
