import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { requireAuth } from "../middlewares/auth.ts";
import { cashAccountRepository } from "../../repositories/cashAccount.ts";
import { cashSnapshotRepository } from "../../repositories/cashSnapshot.ts";
import {
  createAccount,
  deleteCashSnapshot,
  deleteCashSnapshotsByCategory,
  updateAccount,
} from "../../services/snapshot.ts";
import {
  cashCategorySchema,
  createAccountSchema,
  updateAccountSchema,
} from "../../schemas/index.ts";
import { serializeAccount, serializeCashSnapshot } from "../../utils/serialize.ts";
import { BadRequestError, NotFoundError } from "../../core/errors.ts";
import type { AppEnv } from "../types.ts";

export const accountsRoutes = new Hono<AppEnv>()
  .use("*", requireAuth)
  .get("/", async (c) => {
    const accounts = await cashAccountRepository.list(c.get("user").id);
    return c.json(accounts.map(serializeAccount));
  })
  .get("/snapshots", async (c) => {
    const snapshots = await cashSnapshotRepository.history(c.get("user").id);
    return c.json(snapshots.map(serializeCashSnapshot));
  })
  .delete("/snapshots/categories/:category", async (c) => {
    const parsed = cashCategorySchema.safeParse(c.req.param("category"));
    if (!parsed.success) throw new BadRequestError("Invalid cash snapshot category");
    const result = await deleteCashSnapshotsByCategory(c.get("user").id, parsed.data);
    return c.json(result);
  })
  .delete("/snapshots/:id", async (c) => {
    const id = c.req.param("id");
    const deleted = await deleteCashSnapshot(c.get("user").id, id);
    if (!deleted) throw new NotFoundError("Cash snapshot not found");
    return c.json({ ok: true });
  })
  .post("/", zValidator("json", createAccountSchema), async (c) => {
    const account = await createAccount(c.get("user").id, c.req.valid("json"));
    return c.json(serializeAccount(account), 201);
  })
  .put("/:id", zValidator("json", updateAccountSchema), async (c) => {
    const account = await updateAccount(c.get("user").id, c.req.param("id"), c.req.valid("json"));
    return c.json(serializeAccount(account));
  })
  .delete("/:id", async (c) => {
    const id = c.req.param("id");
    const existing = await cashAccountRepository.findById(c.get("user").id, id);
    if (!existing) throw new NotFoundError("Account not found");
    await cashAccountRepository.delete(c.get("user").id, id);
    return c.json({ ok: true });
  });
