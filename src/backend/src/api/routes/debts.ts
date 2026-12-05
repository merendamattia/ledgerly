import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { requireAuth } from "../middlewares/auth.ts";
import { debtRepository } from "../../repositories/debt.ts";
import { debtSnapshotRepository } from "../../repositories/debtSnapshot.ts";
import {
  createDebt,
  deleteAllDebtSnapshots,
  deleteDebtSnapshot,
  updateDebt,
} from "../../services/snapshot.ts";
import {
  createDebtSchema,
  updateDebtSchema,
} from "../../schemas/index.ts";
import { serializeDebt, serializeDebtSnapshot } from "../../utils/serialize.ts";
import { NotFoundError } from "../../core/errors.ts";
import type { AppEnv } from "../types.ts";

export const debtsRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .get("/", async (c) => {
    const debts = await debtRepository.list(c.get("user").id);
    return c.json(debts.map(serializeDebt));
  })
  .get("/snapshots", async (c) => {
    const snapshots = await debtSnapshotRepository.history(c.get("user").id);
    return c.json(snapshots.map(serializeDebtSnapshot));
  })
  .delete("/snapshots", async (c) => {
    const result = await deleteAllDebtSnapshots(c.get("user").id);
    return c.json(result);
  })
  .delete("/snapshots/:id", async (c) => {
    const id = c.req.param("id");
    const deleted = await deleteDebtSnapshot(c.get("user").id, id);
    if (!deleted) throw new NotFoundError("Debt snapshot not found");
    return c.json({ ok: true });
  })
  .post("/", zValidator("json", createDebtSchema), async (c) => {
    const debt = await createDebt(c.get("user").id, c.req.valid("json"));
    return c.json(serializeDebt(debt), 201);
  })
  .put("/:id", zValidator("json", updateDebtSchema), async (c) => {
    const debt = await updateDebt(c.get("user").id, c.req.param("id"), c.req.valid("json"));
    return c.json(serializeDebt(debt));
  })
  .delete("/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await debtRepository.findById(c.get("user").id, id);
    if (!existing) throw new NotFoundError("Debt not found");
    await debtRepository.delete(c.get("user").id, id);
    return c.json({ ok: true });
  });
