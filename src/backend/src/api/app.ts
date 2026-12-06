import { Hono } from "hono";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { logger as honoLogger } from "hono/logger";
import { randomUUID } from "node:crypto";
import { auth } from "../core/auth.ts";
import { config } from "../core/config.ts";
import { logger } from "../core/logger.ts";
import { AppError } from "../core/errors.ts";
import { bumpCacheGeneration } from "../core/responseCache.ts";
import type { AppEnv } from "./types.ts";
import { settingsRoutes } from "./routes/settings.ts";
import { accountsRoutes } from "./routes/accounts.ts";
import { categoriesRoutes } from "./routes/categories.ts";
import { expensesRoutes } from "./routes/expenses.ts";
import { recurringRoutes } from "./routes/recurring.ts";
import { importRoutes } from "./routes/import.ts";
import { tickersRoutes } from "./routes/tickers.ts";
import { holdingsRoutes } from "./routes/holdings.ts";
import { investmentTransactionsRoutes } from "./routes/investment-transactions.ts";
import { investmentImportRoutes } from "./routes/investment-import.ts";
import { snapshotImportRoutes } from "./routes/snapshot-import.ts";
import { debtsRoutes } from "./routes/debts.ts";
import { pensionRoutes } from "./routes/pension.ts";
import { rebalanceRoutes } from "./routes/rebalance.ts";
import { pillarsRoutes } from "./routes/pillars.ts";
import { cronRoutes } from "./routes/cron.ts";
import { dashboardRoutes } from "./routes/dashboard.ts";
import { databaseRoutes } from "./routes/database.ts";
import { usersRoutes } from "./routes/users.ts";
import { integrationsRoutes } from "./routes/integrations.ts";
import { notificationsRoutes } from "./routes/notifications.ts";
import { analysisRoutes } from "./routes/analysis.ts";
import { mcpRoutes } from "./routes/mcp.ts";

// The Hono app is the backend's only HTTP surface. Routes are transport-only:
// they validate input, delegate to services, and shape responses. All domain
// logic lives in services/, all DB access in repositories/.
const app = new Hono<AppEnv>().basePath("/api");

app.use("*", async (c, next) => {
  const requestId = randomUUID();
  c.set("requestId", requestId);
  c.header("X-Request-Id", requestId);
  await next();
});
app.use("*", honoLogger());
// gzip JSON responses (matrices/history payloads are large and highly repetitive).
app.use("*", compress());
app.use(
  "*",
  cors({
    origin: config.FRONTEND_URL,
    credentials: true,
    allowHeaders: ["Content-Type", "Authorization", "Idempotency-Key", "x-cron-secret", "MCP-Protocol-Version"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    exposeHeaders: ["WWW-Authenticate"],
  }),
);

// Any write may change what a cached GET returns: invalidate once the handler
// (and its transaction) has finished, before the client sees the response.
app.use("*", async (c, next) => {
  await next();
  // The MCP endpoint itself is a POST even for reads; its tool calls run as
  // in-process API requests that pass through here and bump on their own.
  if (
    !["GET", "HEAD", "OPTIONS"].includes(c.req.method) &&
    !c.req.path.startsWith("/api/auth/") &&
    c.req.path !== "/api/mcp"
  ) {
    await bumpCacheGeneration();
  }
});

const OAUTH_CLIENT_ENDPOINTS = new Set(
  ["register", "token", "revoke", "introspect"].map((name) => `/api/auth/oauth2/${name}`),
);

// Better Auth owns the public/session endpoints under /api/auth/*. The admin
// plugin remains available to server-side callers, but its HTTP namespace is
// intentionally not exposed: Ledgerly's users route applies onboarding,
// provisioning, and role policy around account creation.
app.on(["GET", "POST"], "/auth/*", (c) => {
  const pathname = new URL(c.req.url).pathname;
  if (
    pathname === "/api/auth/change-password" ||
    pathname === "/api/auth/admin" ||
    pathname.startsWith("/api/auth/admin/")
  ) {
    return c.json({ error: "Not Found" }, 404);
  }
  // OAuth client-to-server endpoints authenticate the client (PKCE, client id/secret,
  // the token itself), never the browser session: drop cookies so a client that shares
  // a cookie jar with a signed-in browser (Postman, desktop apps) isn't refused by the
  // CSRF origin check, and so no session acts as ambient authority there.
  if (c.req.method === "POST" && OAUTH_CLIENT_ENDPOINTS.has(pathname)) {
    const headers = new Headers(c.req.raw.headers);
    headers.delete("cookie");
    return auth.handler(new Request(c.req.raw, { headers }));
  }
  return auth.handler(c.req.raw);
});

app.onError((err, c) => {
  const requestId = c.get("requestId");
  if (
    c.req.path === "/api/integrations/transactions" &&
    err instanceof HTTPException &&
    err.status === 400 &&
    err.message === "Malformed JSON in request body"
  ) {
    logger.warn("Apple Wallet integration payload validation failed", {
      requestId,
      integrationUserId: c.get("integrationUserId"),
      reason: "malformed_json",
    });
    return c.json(
      {
        error: "Invalid Wallet payload",
        code: "INTEGRATION_PAYLOAD_INVALID",
        requestId,
      },
      400,
    );
  }
  // Domain errors carry their own HTTP status.
  if (err instanceof AppError) {
    return c.json({ error: err.message, requestId }, err.status as 400);
  }
  // Prisma "record not found" on update/delete.
  if (typeof err === "object" && err && "code" in err && (err as { code: string }).code === "P2025") {
    return c.json({ error: "Not found", requestId }, 404);
  }
  const integrationUserId = c.get("integrationUserId");
  logger.error("Unhandled error", {
    path: c.req.path,
    requestId,
    ...(integrationUserId ? { integrationUserId } : {}),
    error: String(err),
  });
  return c.json({ error: "Internal Server Error", code: "INTERNAL_SERVER_ERROR", requestId }, 500);
});

app.notFound((c) => c.json({ error: "Not Found" }, 404));

// Feature route groups are chained here so the exported AppType stays accurate
// for the frontend's typed Hono RPC client.
const routes = app
  .get("/health", (c) => c.json({ status: "ok" as const }))
  .route("/users", usersRoutes)
  .route("/settings", settingsRoutes)
  .route("/accounts", accountsRoutes)
  .route("/categories", categoriesRoutes)
  .route("/expenses", expensesRoutes)
  .route("/integrations", integrationsRoutes)
  .route("/mcp", mcpRoutes)
  .route("/notifications", notificationsRoutes)
  .route("/recurring-expenses", recurringRoutes)
  .route("/expenses/import", importRoutes)
  .route("/tickers", tickersRoutes)
  .route("/holdings", holdingsRoutes)
  .route("/investment-transactions/import", investmentImportRoutes)
  .route("/investment-transactions", investmentTransactionsRoutes)
  .route("/snapshots/import", snapshotImportRoutes)
  .route("/debts", debtsRoutes)
  .route("/pension", pensionRoutes)
  .route("/rebalance-groups", rebalanceRoutes)
  .route("/pillars", pillarsRoutes)
  .route("/cron", cronRoutes)
  .route("/dashboard", dashboardRoutes)
  .route("/analysis", analysisRoutes)
  .route("/database", databaseRoutes);

export { app };
export type AppType = typeof routes;
