import { z } from "zod";

// Input validation schemas (used by @hono/zod-validator at the API boundary).

export const tickerTypeSchema = z.enum(["EQUITY", "ETF", "CRYPTO", "BOND", "COMMODITY"]);
export const categoryKindSchema = z.enum(["INCOME", "EXPENSE"]);
export const txDirectionSchema = z.enum(["INCOME", "EXPENSE"]);
export const investmentSideSchema = z.enum(["BUY", "SELL"]);
export const cashCategorySchema = z.enum(["LIQUIDITY", "CREDIT", "OTHER_ASSET"]);
export const investmentImportFieldSchema = z.enum(["ticker", "price", "quantity", "total", "date", "broker"]);

// --- Assets / tickers -------------------------------------------------------
export const addAssetSchema = z.object({
  symbol: z.string().trim().min(1).max(32),
  type: tickerTypeSchema,
  isin: z.string().trim().length(12).toUpperCase().optional(),
});

// Manually-tracked asset (a bond/commodity Yahoo can't price). The user supplies
// the metadata and an initial price; no provider backfill runs for it.
export const addManualAssetSchema = z.object({
  symbol: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(120),
  type: tickerTypeSchema,
  currency: z.string().trim().length(3).toUpperCase(),
  isin: z.string().trim().length(12).toUpperCase().optional(),
  price: z.number().nonnegative(),
});

// Rename a tracked asset (a user-friendly nickname; symbol/ISIN are unchanged).
export const renameTickerSchema = z.object({
  name: z.string().trim().min(1).max(120),
});

// Set/update the current price of a manually-tracked asset.
export const setManualPriceSchema = z.object({
  price: z.number().nonnegative(),
  date: z.coerce.date().optional(),
});

export const tickerSearchSchema = z.object({
  q: z.string().trim().min(1).max(64),
  type: tickerTypeSchema.optional(),
});

// --- Investment transactions (buy/sell ledger) ------------------------------
export const createInvestmentTxSchema = z.object({
  tickerId: z.string().min(1),
  cashAccountId: z.string().min(1),
  date: z.coerce.date(),
  side: investmentSideSchema,
  quantity: z.number().positive(),
  price: z.number().nonnegative(),
  fee: z.number().nonnegative().optional(),
  note: z.string().trim().max(280).nullable().optional(),
});

// Edit keeps the same ticker (the position drives the ticker); everything else
// can change. recomputeHolding runs on the existing ticker after the update.
export const updateInvestmentTxSchema = createInvestmentTxSchema.omit({ tickerId: true });

export const investmentTxFiltersSchema = z.object({
  tickerId: z.string().min(1).optional(),
  side: investmentSideSchema.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  limit: z.coerce.number().int().positive().max(5000).optional(),
  offset: z.coerce.number().int().nonnegative().optional(),
});

// One row of an investment CSV import. The frontend has already mapped the raw
// ticker/broker strings to real ids; rows duplicating an existing movement are
// skipped server-side. Same field shape as createInvestmentTxSchema.
export const importInvestmentTxRowSchema = createInvestmentTxSchema;

export const investmentImportColumnMapSchema = z.object({
  ticker: z.number().int().nonnegative().nullable().default(null),
  price: z.number().int().nonnegative().nullable().default(null),
  quantity: z.number().int().nonnegative().nullable().default(null),
  total: z.number().int().nonnegative().nullable().default(null),
  date: z.number().int().nonnegative().nullable().default(null),
  broker: z.number().int().nonnegative().nullable().default(null),
  defaults: z
    .object({
      ticker: z.string().trim().min(1).optional(),
      date: z.string().trim().min(1).optional(),
      broker: z.string().trim().min(1).optional(),
    })
    .default({}),
  skipHeader: z.boolean().default(true),
});

export const importInvestmentTxCommitSchema = z.object({
  rows: z.array(importInvestmentTxRowSchema).min(1).max(5000),
});

/**
 * Day the value applies to: create/edit records it as that day's snapshot.
 * Optional (defaults to today); a day in the future is refused.
 */
const snapshotDateSchema = z.coerce
  .date()
  .refine((date) => date.getTime() <= Date.now() + 86_400_000, "Snapshot date cannot be in the future")
  .optional();

// --- Debts (liabilities) ----------------------------------------------------
export const createDebtSchema = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.string().trim().min(1).max(40).default("LOAN"),
  currency: z.string().trim().length(3).toUpperCase(),
  amount: z.number().nonnegative(),
  note: z.string().trim().max(280).nullable().optional(),
  snapshotDate: snapshotDateSchema,
});

// `.partial()` would keep `type`'s default and reset it to LOAN on every edit.
export const updateDebtSchema = createDebtSchema
  .extend({ type: z.string().trim().min(1).max(40).optional() })
  .partial();

// --- Bulk snapshot import (date,account1,account2,… CSV/TSV) -----------------
// Each non-date column maps to a target: skip it, point it at an existing cash
// account / debt, or create a new one. `index` is the column position in the file.
export const snapshotImportColumnSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("skip"), index: z.number().int().nonnegative() }),
  z.object({
    action: z.literal("existing"),
    index: z.number().int().nonnegative(),
    kind: z.enum(["CASH", "DEBT"]),
    id: z.string().min(1),
  }),
  z.object({
    action: z.literal("create"),
    index: z.number().int().nonnegative(),
    name: z.string().trim().min(1).max(80),
    // A new cash account in one of the three categories, or a new debt.
    kind: z.enum(["LIQUIDITY", "CREDIT", "OTHER_ASSET", "DEBT"]),
    currency: z.string().trim().length(3).toUpperCase(),
  }),
]);

export const snapshotImportCommitSchema = z.object({
  dateColumn: z.number().int().nonnegative(),
  columns: z.array(snapshotImportColumnSchema),
  rows: z.array(z.array(z.string())).min(1).max(10000),
});

// --- Cash snapshots (dated balances) ----------------------------------------
// --- Debt snapshots (dated amounts) -----------------------------------------
// --- Pension funds -----------------------------------------------------------
export const createPensionFundSchema = z.object({
  name: z.string().trim().min(1).max(80),
  currency: z.string().trim().length(3).toUpperCase().default("EUR"),
  note: z.string().trim().max(280).nullable().optional(),
});
// The create default would turn an edit that leaves the currency out into a change to EUR.
export const updatePensionFundSchema = createPensionFundSchema
  .partial()
  .extend({ currency: z.string().trim().length(3).toUpperCase().optional() });

export const pensionValuationSchema = z.object({
  date: z.coerce.date(),
  value: z.number().nonnegative(),
  units: z.number().positive().nullable().optional(),
  note: z.string().trim().max(280).nullable().optional(),
});
export const updatePensionValuationSchema = pensionValuationSchema.partial();

export const pensionContributionSchema = z
  .object({
    date: z.coerce.date(),
    tfr: z.number().nonnegative().default(0),
    employee: z.number().nonnegative().default(0),
    employer: z.number().nonnegative().default(0),
    note: z.string().trim().max(280).nullable().optional(),
  })
  .refine((c) => c.tfr + c.employee + c.employer > 0, {
    message: "A contribution needs at least one positive amount",
  });
/** A table of contributions or valuations imported in one request: all rows are saved, or none. */
export const importPensionContributionsSchema = z.object({ rows: z.array(pensionContributionSchema).min(1).max(600) });
export const importPensionValuationsSchema = z.object({ rows: z.array(pensionValuationSchema).min(1).max(600) });
export const updatePensionContributionSchema = z.object({
  date: z.coerce.date().optional(),
  tfr: z.number().nonnegative().optional(),
  employee: z.number().nonnegative().optional(),
  employer: z.number().nonnegative().optional(),
  note: z.string().trim().max(280).nullable().optional(),
});

const pensionUnitPriceSchema = z.object({
  date: z.coerce.date(),
  price: z.number().positive(),
});
/** One or many month-end unit prices (a pasted year from the fund's site). */
export const pensionUnitPricesSchema = z.object({
  prices: z.array(pensionUnitPriceSchema).min(1).max(600),
});
export const updatePensionUnitPriceSchema = pensionUnitPriceSchema.partial();

// --- Holdings ---------------------------------------------------------------
export const createHoldingSchema = z.object({
  tickerId: z.string().min(1),
  quantity: z.number().positive(),
  avgCost: z.number().nonnegative(),
  cashAccountId: z.string().min(1).nullable().optional(),
});

export const updateHoldingSchema = z.object({
  quantity: z.number().positive().optional(),
  avgCost: z.number().nonnegative().optional(),
  cashAccountId: z.string().min(1).nullable().optional(),
});

// --- Cash accounts ----------------------------------------------------------
export const createAccountSchema = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.string().trim().min(1).max(40).default("BANK"),
  category: cashCategorySchema.default("LIQUIDITY"),
  currency: z.string().trim().length(3).toUpperCase(),
  balance: z.number().default(0),
  note: z.string().trim().max(280).nullable().optional(),
  snapshotDate: snapshotDateSchema,
});

// NOTE: not `createAccountSchema.partial()` — Zod keeps the inner `.default()`
// through `.partial()`, so an edit that omits `category`/`type` would silently
// reset them (an OTHER_ASSET account would jump to LIQUIDITY). Redeclare the
// fields optional with no defaults so partial updates only touch what they send.
export const updateAccountSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  type: z.string().trim().min(1).max(40).optional(),
  category: cashCategorySchema.optional(),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  balance: z.number().optional(),
  note: z.string().trim().max(280).nullable().optional(),
  snapshotDate: snapshotDateSchema,
});

// --- Categories -------------------------------------------------------------
export const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(60),
  kind: categoryKindSchema,
  emoji: z.string().trim().min(1).max(16).optional(),
});

export const updateCategorySchema = createCategorySchema.partial();

// --- Transactions (expenses/income) -----------------------------------------
export const createTransactionSchema = z.object({
  categoryId: z.string().min(1).nullable().optional(),
  date: z.coerce.date(),
  amount: z.number().positive(),
  direction: txDirectionSchema,
  note: z.string().trim().max(280).nullable().optional(),
});

export const updateTransactionSchema = createTransactionSchema.partial();

// The Shortcut forwards its complete Wallet input. The worker, not the phone,
// interprets this opaque object into Ledgerly's strict transaction schema.
export const integrationTransactionSchema = z
  .record(z.string().min(1).max(100), z.json())
  .refine((payload) => JSON.stringify(payload).length <= 64_000, "Wallet payload is too large");

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2_048),
  keys: z.object({
    p256dh: z.string().min(1).max(512),
    auth: z.string().min(1).max(512),
  }),
}).strict();

// One row from a Budjet CSV import. `category` is the verbatim (lowercase) name;
// the import service resolves it to a Category id (creating it if missing).
export const importRowSchema = z.object({
  direction: txDirectionSchema,
  category: z.string().trim().min(1).max(60).nullable().optional(),
  date: z.coerce.date(),
  amount: z.number().positive(),
  note: z.string().trim().max(280).nullable().optional(),
});

export const importCommitSchema = z.object({
  rows: z.array(importRowSchema).min(1),
});

// --- Recurring expenses -----------------------------------------------------
export const recurIntervalSchema = z.enum(["DAY", "WEEK", "MONTH"]);
export const recurEndModeSchema = z.enum(["NEVER", "AFTER_OCCURRENCES", "ON_DATE"]);

const recurringBaseSchema = z.object({
  categoryId: z.string().min(1).nullable().optional(),
  amount: z.number().positive(),
  direction: txDirectionSchema,
  note: z.string().trim().max(280).nullable().optional(),
  intervalUnit: recurIntervalSchema,
  intervalCount: z.coerce.number().int().min(1).max(365),
  startDate: z.coerce.date(),
  endMode: recurEndModeSchema.default("NEVER"),
  maxOccurrences: z.coerce.number().int().min(1).max(1000).nullable().optional(),
  endDate: z.coerce.date().nullable().optional(),
  enabled: z.boolean().optional(),
});

// AFTER_OCCURRENCES needs a count; ON_DATE needs an end date. Only enforced on
// create — partial updates may omit endMode and tweak a single field.
export const createRecurringSchema = recurringBaseSchema
  .refine((v) => v.endMode !== "AFTER_OCCURRENCES" || v.maxOccurrences != null, {
    message: "maxOccurrences is required when endMode is AFTER_OCCURRENCES",
    path: ["maxOccurrences"],
  })
  .refine((v) => v.endMode !== "ON_DATE" || v.endDate != null, {
    message: "endDate is required when endMode is ON_DATE",
    path: ["endDate"],
  });

// A partial edit must not apply the create-only NEVER default.
export const updateRecurringSchema = recurringBaseSchema.partial().extend({
  endMode: recurEndModeSchema.optional(),
});

export const transactionFiltersSchema = z.object({
  search: z.string().trim().max(280).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  categoryId: z.string().min(1).optional(),
  direction: txDirectionSchema.optional(),
  limit: z.coerce.number().int().positive().max(5000).optional(),
  offset: z.coerce.number().int().nonnegative().optional(),
});

export const transactionSummaryQuerySchema = transactionFiltersSchema.omit({
  limit: true,
  offset: true,
});

export const transactionTagsQuerySchema = transactionFiltersSchema.pick({
  from: true,
  to: true,
  categoryId: true,
  direction: true,
});

// Dashboard query: how many trailing months of cash-flow to return.
export const dashboardQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(60).optional(),
});

// Per-position returns query: ISO day (yyyy-mm-dd) the window starts from.
export const holdingReturnsQuerySchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

// --- Rebalance groups & pillars ----------------------------------------------
export const createRebalanceGroupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  targetPct: z.number().min(0).max(100),
  thresholdPct: z.number().min(0).max(100).default(5),
  tickerIds: z.array(z.string().min(1)).min(1).max(50),
});

export const updateRebalanceGroupSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  targetPct: z.number().min(0).max(100).optional(),
  thresholdPct: z.number().min(0).max(100).optional(),
  tickerIds: z.array(z.string().min(1)).min(1).max(50).optional(),
});

// A pillar member points at exactly one of a cash account or a ticker.
export const upsertPillarSchema = z.object({
  name: z.string().trim().min(1).max(80),
  members: z
    .array(
      z
        .object({
          cashAccountId: z.string().min(1).optional(),
          tickerId: z.string().min(1).optional(),
        })
        .refine((m) => (m.cashAccountId ? !m.tickerId : !!m.tickerId), {
          message: "Set exactly one of cashAccountId or tickerId",
        }),
    )
    .max(100),
});

// --- Settings ---------------------------------------------------------------
export const updateSettingsSchema = z.object({
  baseCurrency: z.string().trim().length(3).toUpperCase().optional(),
  locale: z.enum(["en", "it"]).optional(),
  mcpEnabled: z.boolean().optional(),
}).strict().refine((settings) => Object.keys(settings).length > 0, {
  message: "At least one setting is required",
});

export const acknowledgeReleaseSchema = z
  .object({
    version: z
      .string()
      .trim()
      .regex(
        /^(?:v)?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/,
        "Invalid release version",
      ),
  })
  .strict();

// --- Account administration and security -----------------------------------
export const createUserSchema = z.object({
  email: z.string().trim().email(),
  name: z.string().trim().min(1).max(120).optional(),
  password: z.string().min(8).max(128),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
    confirmation: z.string().min(1),
  })
  .refine((input) => input.newPassword === input.confirmation, {
    path: ["confirmation"],
    message: "Passwords do not match",
  });

// MCP tokens: three macro areas, each read or write (write includes read), plus
// "delete", which unlocks the delete tools of every area the token can write.
export const MCP_AREAS = ["activity", "wealth", "insights"] as const;
export type McpArea = (typeof MCP_AREAS)[number];
export const MCP_SCOPES = [...MCP_AREAS.flatMap((a) => [`${a}:read`, `${a}:write`] as const), "delete"] as const;
export const MCP_EXPIRY_DAYS = [7, 30, 90, 365] as const;

const mcpScopesSchema = z
  .array(z.enum(MCP_SCOPES))
  .refine((scopes) => scopes.some((s) => s !== "delete"), { message: "Pick read or write for at least one area" })
  .transform((scopes) => [...new Set(scopes)]);

export const createMcpTokenSchema = z.object({
  name: z.string().trim().min(1).max(60),
  scopes: mcpScopesSchema,
  expiresInDays: z.literal(MCP_EXPIRY_DAYS),
});

export const mcpAuditLogQuerySchema = z.object({
  tokenId: z.string().min(1).optional(),
  outcome: z.enum(["ok", "error", "denied"]).optional(),
  limit: z.coerce.number().int().min(1).max(5000).default(50),
  offset: z.coerce.number().int().nonnegative().default(0),
});
