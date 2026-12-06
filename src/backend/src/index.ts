import { app } from "./api/app.ts";
import { wellKnownRoutes } from "./api/wellKnown.ts";
import { config } from "./core/config.ts";
import { ensureAdminUser } from "./core/bootstrap.ts";
import { startScheduler } from "./services/cron/scheduler.ts";
import { logger } from "./core/logger.ts";
import { bumpCacheGeneration } from "./core/responseCache.ts";

// Ensure the bootstrap admin exists and has personal defaults before accepting traffic.
await ensureAdminUser();
// A new deploy may shape responses differently: start from an empty cache.
await bumpCacheGeneration();

// Start the in-process nightly scheduler (no external Coolify task needed).
if (config.CRON_ENABLED) await startScheduler();

logger.info("Backend started", { port: config.PORT });

// Bun serves the default export's `fetch` handler on the given port.
export default {
  port: config.PORT,
  fetch: (request: Request, server: unknown) =>
    // No URL parse per request: the path starts at the first "/" after "scheme://".
    request.url.startsWith("/.well-known/", request.url.indexOf("/", 8))
      ? wellKnownRoutes.fetch(request, server)
      : app.fetch(request, server),
};
