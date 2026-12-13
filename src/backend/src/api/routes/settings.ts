import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { requireAuth } from "../middlewares/auth.ts";
import { settingsRepository } from "../../repositories/settings.ts";
import { getCurrentRelease } from "../../services/releaseNotes.ts";
import { acknowledgeReleaseSchema, updateSettingsSchema } from "../../schemas/index.ts";
import type { AppEnv } from "../types.ts";

export const settingsRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .get("/", async (c) => c.json(await settingsRepository.get(c.get("user").id)))
  .put("/", zValidator("json", updateSettingsSchema), async (c) => {
    const data = c.req.valid("json");
    return c.json(await settingsRepository.update(c.get("user").id, data));
  })
  // Notes of the release this backend runs, read from its own CHANGELOG.md, never cached.
  .get("/release", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await getCurrentRelease());
  })
  .post("/release-acknowledgement", zValidator("json", acknowledgeReleaseSchema), async (c) => {
    const { version } = c.req.valid("json");
    const userId = c.get("user").id;
    // Only the deployed release is recorded. A tab still showing other notes (loaded before a
    // deploy) closes without marking the deployed release as seen, so it is announced next time.
    if (version !== (await getCurrentRelease()).version) return c.json(await settingsRepository.get(userId));
    return c.json(await settingsRepository.acknowledgeRelease(userId, version));
  });
