import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { requireAuth } from "../middlewares/auth.ts";
import { pensionRepository } from "../../repositories/pension.ts";
import { listPensionFunds } from "../../services/pension.ts";
import {
  createPensionFundSchema,
  pensionContributionSchema,
  pensionValuationSchema,
  updatePensionContributionSchema,
  updatePensionFundSchema,
  updatePensionValuationSchema,
} from "../../schemas/index.ts";
import { NotFoundError } from "../../core/errors.ts";
import type { AppEnv } from "../types.ts";

/** Pension funds: manual official valuations and payslip-split contributions. */
export const pensionRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .get("/", async (c) => c.json(await listPensionFunds(c.get("user").id)))
  .post("/funds", zValidator("json", createPensionFundSchema), async (c) => {
    const fund = await pensionRepository.createFund(c.get("user").id, c.req.valid("json"));
    return c.json({ id: fund.id }, 201);
  })
  .put("/funds/:id", zValidator("json", updatePensionFundSchema), async (c) => {
    const fund = await pensionRepository.updateFund(
      c.get("user").id,
      c.req.param("id"),
      c.req.valid("json"),
    );
    if (!fund) throw new NotFoundError("Pension fund not found");
    return c.json({ ok: true as const });
  })
  .delete("/funds/:id", async (c) => {
    if (!(await pensionRepository.deleteFund(c.get("user").id, c.req.param("id")))) {
      throw new NotFoundError("Pension fund not found");
    }
    return c.json({ ok: true as const });
  })
  .post("/funds/:id/valuations", zValidator("json", pensionValuationSchema), async (c) => {
    const row = await pensionRepository.upsertValuation(
      c.get("user").id,
      c.req.param("id"),
      c.req.valid("json"),
    );
    if (!row) throw new NotFoundError("Pension fund not found");
    return c.json({ id: row.id }, 201);
  })
  .put("/valuations/:id", zValidator("json", updatePensionValuationSchema), async (c) => {
    const row = await pensionRepository.updateValuation(
      c.get("user").id,
      c.req.param("id"),
      c.req.valid("json"),
    );
    if (!row) throw new NotFoundError("Pension valuation not found");
    return c.json({ ok: true as const });
  })
  .delete("/valuations/:id", async (c) => {
    if (!(await pensionRepository.deleteValuation(c.get("user").id, c.req.param("id")))) {
      throw new NotFoundError("Pension valuation not found");
    }
    return c.json({ ok: true as const });
  })
  .post("/funds/:id/contributions", zValidator("json", pensionContributionSchema), async (c) => {
    const row = await pensionRepository.createContribution(
      c.get("user").id,
      c.req.param("id"),
      c.req.valid("json"),
    );
    if (!row) throw new NotFoundError("Pension fund not found");
    return c.json({ id: row.id }, 201);
  })
  .put("/contributions/:id", zValidator("json", updatePensionContributionSchema), async (c) => {
    const row = await pensionRepository.updateContribution(
      c.get("user").id,
      c.req.param("id"),
      c.req.valid("json"),
    );
    if (!row) throw new NotFoundError("Pension contribution not found");
    return c.json({ ok: true as const });
  })
  .delete("/contributions/:id", async (c) => {
    if (!(await pensionRepository.deleteContribution(c.get("user").id, c.req.param("id")))) {
      throw new NotFoundError("Pension contribution not found");
    }
    return c.json({ ok: true as const });
  });
