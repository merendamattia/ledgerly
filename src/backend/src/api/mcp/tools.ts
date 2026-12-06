import { z } from "zod";
import {
  addAssetSchema,
  addManualAssetSchema,
  cashCategorySchema,
  categoryKindSchema,
  createAccountSchema,
  createCategorySchema,
  createDebtSchema,
  createHoldingSchema,
  createInvestmentTxSchema,
  createPensionFundSchema,
  createRebalanceGroupSchema,
  createRecurringSchema,
  createTransactionSchema,
  dashboardQuerySchema,
  holdingReturnsQuerySchema,
  investmentTxFiltersSchema,
  pensionContributionSchema,
  pensionUnitPricesSchema,
  pensionValuationSchema,
  renameTickerSchema,
  setManualPriceSchema,
  tickerSearchSchema,
  transactionFiltersSchema,
  transactionSummaryQuerySchema,
  transactionTagsQuerySchema,
  updateAccountSchema,
  updateCategorySchema,
  updateDebtSchema,
  updateHoldingSchema,
  updateInvestmentTxSchema,
  updatePensionContributionSchema,
  updatePensionFundSchema,
  updatePensionUnitPriceSchema,
  updatePensionValuationSchema,
  updateRebalanceGroupSchema,
  updateRecurringSchema,
  updateTransactionSchema,
  upsertPillarSchema,
  type McpArea,
} from "../../schemas/index.ts";
import {
  importBalanceSnapshots,
  importInvestmentTransactions,
  importPensionContributions,
  importPensionUnitPrices,
  importPensionValuations,
  importTransactions,
  type Api,
} from "./imports.ts";

/** read: sees data · write: adds and edits (needs `<area>:write`) · delete: also needs the "delete" scope. */
export type McpLevel = "read" | "write" | "delete";

/** One API route as the MCP layer calls it; the catalogue (catalog.ts) groups routes into the tools a client sees. */
export type McpRoute = {
  name: string;
  area: McpArea;
  level: McpLevel;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** API path under /api; `:name` segments become required string arguments. */
  path: string;
  description: string;
  /** Query string arguments (GET), validated again by the route. */
  query?: z.ZodObject;
  /** JSON body, passed as the `data` argument and validated again by the route. */
  body?: z.ZodType;
  /** Arguments only the MCP layer reads (sampling, filters on the result); never sent to the route. */
  shape?: z.ZodObject;
  /** Trims a successful response to what the token's scopes may see, and to what a model needs. */
  project?: (data: any, scopes: readonly string[], args: Record<string, any>) => unknown;
  /** Instead of one call to `path`: reads the arguments (a CSV import) and makes its own API calls. */
  run?: (args: any, api: Api) => Promise<unknown>;
};

// ponytail: every row points at an existing route; the route keeps validation,
// owner scoping and cache invalidation. Add a row, then name it in a catalogue tool.
const t = (
  area: McpArea,
  level: McpLevel,
  name: string,
  method: McpRoute["method"],
  path: string,
  description: string,
  schemas: Pick<McpRoute, "query" | "body" | "shape" | "project" | "run"> = {},
): McpRoute => ({ area, level, name, method, path, description, ...schemas });

/**
 * Insights are aggregates: the dashboard's movement and position rows need the area that owns them.
 * An allowlist, so a field added to /dashboard later stays hidden until it is listed here.
 */
function projectDashboard(data: Record<string, any>, scopes: readonly string[]) {
  const canRead = (area: McpArea) => allows(scopes, { area, level: "read" });
  const { holdings, ...totals } = data.netWorth ?? {};
  return {
    netWorth: data.netWorth && { ...totals, ...(canRead("wealth") ? { holdings } : {}) },
    cashFlowMonth: data.cashFlowMonth,
    cashFlowSeries: data.cashFlowSeries,
    categoryBreakdown: data.categoryBreakdown,
    categoryBreakdownMonth: data.categoryBreakdownMonth,
    ...(canRead("activity") ? { recentTransactions: data.recentTransactions?.map(movement) } : {}),
  };
}

// --- Model-sized results -------------------------------------------------------------------
// ponytail: the routes answer the web app (full history, nested parents); tools trim that here
// instead of adding MCP-only endpoints. The route still does the full work, served from the
// response cache; what shrinks is what the model has to read.

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
type Interval = "day" | "week" | "month" | "year";

/** from/to/interval of a dated series; one point per period (the last one in it). */
const seriesShape = (interval: Interval, extra: z.ZodRawShape = {}) =>
  z.object({
    from: isoDay.optional().describe("First day to include, YYYY-MM-DD."),
    to: isoDay.optional().describe("Last day to include, YYYY-MM-DD."),
    interval: z
      .enum(["day", "week", "month", "year"])
      .default(interval)
      .describe(`One point per period, the last one in it (default ${interval}). Use day only for short ranges.`),
    ...extra,
  });

function periodOf(day: string, interval: Interval): string {
  if (interval === "year") return day.slice(0, 4);
  if (interval === "month") return day.slice(0, 7);
  if (interval === "day") return day;
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7)); // ISO week: from Monday
  return date.toISOString().slice(0, 10);
}

/** Rows within from..to, one per period (and per group), the last of each, oldest first. */
export function sampleSeries<T>(
  rows: readonly T[],
  args: { from?: string; to?: string; interval?: Interval },
  dayOf: (row: T) => string,
  groupOf: (row: T) => string = () => "",
): T[] {
  const kept = new Map<string, { day: string; row: T }>();
  for (const row of rows) {
    const day = dayOf(row).slice(0, 10);
    if ((args.from && day < args.from) || (args.to && day > args.to)) continue;
    const key = `${groupOf(row)}|${periodOf(day, args.interval ?? "month")}`;
    const current = kept.get(key);
    if (!current || current.day <= day) kept.set(key, { day, row });
  }
  return [...kept.values()].sort((a, b) => a.day.localeCompare(b.day)).map((entry) => entry.row);
}

const DROPPED_KEYS = new Set(["userId", "createdAt", "updatedAt"]);
const MIDNIGHT = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.000)?Z$/;

/**
 * What every tool result goes through: no owner ids or row timestamps, no null fields, midnight
 * dates as YYYY-MM-DD, floats cut to 10 decimals: the finest scale the database stores, so a value
 * the model reads back and writes again is exact, while computed floats lose their binary noise.
 */
export function compact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compact);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, field] of Object.entries(value)) {
      if (field === null || field === undefined || DROPPED_KEYS.has(key)) continue;
      out[key] = compact(field);
    }
    return out;
  }
  if (typeof value === "string") return value.match(MIDNIGHT)?.[1] ?? value;
  if (typeof value === "number" && !Number.isInteger(value)) {
    return Number(value.toFixed(10));
  }
  return value;
}

type Row = Record<string, any>;
const movement = (t: Row) => ({
  id: t.id,
  date: t.date,
  amount: t.amount,
  direction: t.direction,
  note: t.note,
  category: t.category?.name,
  categoryId: t.categoryId,
  recurringExpenseId: t.recurringExpenseId,
});

/** Balance snapshots sampled per account (or debt), with the parent's name instead of the whole row. */
function projectSnapshots(parent: "cashAccount" | "debt", value: "balance" | "amount") {
  const idKey = parent === "cashAccount" ? "cashAccountId" : "debtId";
  return (rows: Row[], _scopes: readonly string[], args: Row) => {
    // Every account has years of daily balances: without dates, the last 12 months.
    const lastYear = new Date(Date.now());
    const month = lastYear.getUTCMonth();
    lastYear.setUTCFullYear(lastYear.getUTCFullYear() - 1);
    if (lastYear.getUTCMonth() !== month) lastYear.setUTCDate(0); // from 29 February: the 28th, not 1 March
    const window = args.from || args.to ? args : { ...args, from: lastYear.toISOString().slice(0, 10) };
    return sampleSeries(
      rows.filter((row) => !args[idKey] || row[idKey] === args[idKey]),
      window,
      (row) => row.date,
      (row) => row[idKey],
    ).map((row) => ({
      id: row.id,
      date: row.date,
      // Two accounts can share a name and differ in currency: the id and the currency say which.
      [idKey]: row[idKey],
      [parent === "cashAccount" ? "account" : "debt"]: row[parent]?.name,
      currency: row[parent]?.currency,
      [value]: row[value],
      note: row.note,
    }));
  };
}

const sampled = (dayKey: string) => (rows: Row[], _scopes: readonly string[], args: Row) =>
  sampleSeries(rows, args, (row) => row[dayKey]);

/** The forecast's headline numbers and percentile bands per year, instead of 240 months × 9 statistics. */
function projectAnalysis(data: Row, _scopes: readonly string[], args: Row) {
  const forecast = data.forecast;
  if (!forecast) return data;
  const { series = {}, contributions = {}, ...payload } = forecast.payload ?? {};
  const band = (points: Row[]) =>
    sampleSeries(points ?? [], args, (point) => point.date).map(({ date, p10, p50, p90, mean }) => ({ date, p10, p50, p90, mean }));
  return {
    generation: data.generation,
    previousAnalysis: data.previousAnalysis,
    forecast: {
      generatedAt: forecast.generatedAt,
      dataCutoff: forecast.dataCutoff,
      effectiveLookbackMonths: forecast.effectiveLookbackMonths,
      observationMonths: forecast.observationMonths,
      simulationCount: forecast.simulationCount,
      maxHorizonMonths: forecast.maxHorizonMonths,
      analysis: forecast.analysis,
      ...payload,
      series: Object.fromEntries(Object.entries(series).map(([name, points]) => [name, band(points as Row[])])),
      contributions: Object.fromEntries(
        Object.entries(contributions).map(([name, points]) => [name, sampleSeries((points as Row[]) ?? [], args, (point) => point.date)]),
      ),
    },
  };
}

/** The `csv` argument of an import, with the header and a sample row as its example. */
const csv = (example: string) =>
  z.object({
    csv: z
      .string()
      .min(1)
      .max(900_000)
      .describe(`The table as text, for example:\n${example}`),
  });

export const ROUTES: McpRoute[] = [
  // Activity: income and expense movements, categories, recurring rules.
  t("activity", "read", "list_transactions", "GET", "/expenses", "List income and expense movements, newest first. Filter by text (note/category), date range, category or direction; paginate with limit (default 50) and offset. For totals use summarize_transactions; by month and category use cashflow_matrix.", { query: transactionFiltersSchema.extend({ limit: transactionFiltersSchema.shape.limit.default(50) }), project: (rows: Row[]) => rows.map(movement) }),
  t("activity", "read", "get_transaction", "GET", "/expenses/:id", "One movement by id.", { project: movement }),
  t("activity", "read", "summarize_transactions", "GET", "/expenses/summary", "Totals of income, expenses and net for the movements matching the filters.", { query: transactionSummaryQuerySchema }),
  t("activity", "read", "list_transaction_tags", "GET", "/expenses/tags", "#tags used in movement notes, with counts, for the filters.", { query: transactionTagsQuerySchema }),
  t("activity", "write", "create_transaction", "POST", "/expenses", "Record an income or expense. Amount is positive; direction says INCOME or EXPENSE. ", { body: createTransactionSchema }),
  t("activity", "write", "update_transaction", "PUT", "/expenses/:id", "Edit a movement.", { body: updateTransactionSchema }),
  t("activity", "delete", "delete_transaction", "DELETE", "/expenses/:id", "Delete a movement."),
  t("activity", "read", "list_categories", "GET", "/categories", "Movement categories, optionally only INCOME or EXPENSE ones.", { query: z.object({ kind: categoryKindSchema.optional() }) }),
  t("activity", "write", "create_category", "POST", "/categories", "Create a category.", { body: createCategorySchema }),
  t("activity", "write", "update_category", "PUT", "/categories/:id", "Rename a category or change its emoji or kind.", { body: updateCategorySchema }),
  t("activity", "delete", "delete_category", "DELETE", "/categories/:id", "Delete a category."),
  t("activity", "delete", "delete_unused_categories", "DELETE", "/categories/unused", "Delete every category no movement uses."),
  t("activity", "read", "list_recurring", "GET", "/recurring-expenses", "Recurring movement rules with their schedule and next date.", { project: (rows: Row[]) => rows.map(({ category, ...rule }) => ({ ...rule, category: category?.name })) }),
  t("activity", "write", "create_recurring", "POST", "/recurring-expenses", "Create a recurring movement rule.", { body: createRecurringSchema }),
  t("activity", "write", "update_recurring", "PUT", "/recurring-expenses/:id", "Edit a recurring rule.", { body: updateRecurringSchema }),
  t("activity", "delete", "delete_recurring", "DELETE", "/recurring-expenses/:id", "Delete a recurring rule."),

  // Wealth: accounts, debts, investments, pension, target portfolio.
  t("wealth", "read", "list_accounts", "GET", "/accounts", "Accounts (liquidity, credits, other assets) with current balances."),
  t("wealth", "read", "list_account_snapshots", "GET", "/accounts/snapshots", "Balance history of the accounts: one snapshot per account and period (default month), the last 12 months unless from/to are given. Filter by cashAccountId.", { shape: seriesShape("month", { cashAccountId: z.string().optional().describe("Only this account (list_wealth entity=accounts).") }), project: projectSnapshots("cashAccount", "balance") }),
  t("wealth", "write", "create_account", "POST", "/accounts", "Create an account with its opening balance.", { body: createAccountSchema }),
  t("wealth", "write", "update_account", "PUT", "/accounts/:id", "Edit an account; a new balance is recorded as the snapshot of snapshotDate (today by default).", { body: updateAccountSchema }),
  t("wealth", "delete", "delete_account", "DELETE", "/accounts/:id", "Delete an account."),
  t("wealth", "delete", "delete_account_snapshot", "DELETE", "/accounts/snapshots/:id", "Delete one balance snapshot."),
  t("wealth", "delete", "delete_account_snapshots_by_category", "DELETE", "/accounts/snapshots/categories/:category", `Delete every snapshot of one account category (${cashCategorySchema.options.join(", ")}).`),
  t("wealth", "read", "list_debts", "GET", "/debts", "Debts with their outstanding balance."),
  t("wealth", "read", "list_debt_snapshots", "GET", "/debts/snapshots", "Balance history of the debts: one snapshot per debt and period (default month), the last 12 months unless from/to are given. Filter by debtId.", { shape: seriesShape("month", { debtId: z.string().optional().describe("Only this debt (list_wealth entity=debts).") }), project: projectSnapshots("debt", "amount") }),
  t("wealth", "write", "create_debt", "POST", "/debts", "Create a debt.", { body: createDebtSchema }),
  t("wealth", "write", "update_debt", "PUT", "/debts/:id", "Edit a debt or record its new balance.", { body: updateDebtSchema }),
  t("wealth", "delete", "delete_debt", "DELETE", "/debts/:id", "Delete a debt."),
  t("wealth", "delete", "delete_debt_snapshot", "DELETE", "/debts/snapshots/:id", "Delete one debt snapshot."),
  t("wealth", "delete", "delete_all_debt_snapshots", "DELETE", "/debts/snapshots", "Delete the whole debt balance history."),
  t("wealth", "read", "list_holdings", "GET", "/holdings", "Investment positions: quantity, cost, value, gain."),
  t("wealth", "read", "holdings_history", "GET", "/holdings/history", "Value, invested capital and net contributions of the investment portfolio over time (default one point per month).", { shape: seriesShape("month"), project: sampled("date") }),
  t("wealth", "read", "holdings_benchmark", "GET", "/holdings/benchmark", "Portfolio performance against its benchmark since the first purchase: returns, beta and both series (default one point per month).", { shape: seriesShape("month").pick({ interval: true }), project: (data: Row, _scopes, args) => ({ ...data, series: sampleSeries(data.series ?? [], args, (point: Row) => point.date) }) }),
  t("wealth", "read", "holding_returns", "GET", "/holdings/returns", "Return of each position since a date (YYYY-MM-DD; default since first purchase).", { query: holdingReturnsQuerySchema }),
  t("wealth", "write", "create_holding", "POST", "/holdings", "Add a position directly (without a buy movement).", { body: createHoldingSchema }),
  t("wealth", "write", "update_holding", "PUT", "/holdings/:id", "Edit a position.", { body: updateHoldingSchema }),
  t("wealth", "delete", "delete_holding", "DELETE", "/holdings/:id", "Delete a position."),
  t("wealth", "read", "list_investment_transactions", "GET", "/investment-transactions", "Buy and sell movements, newest first, filterable by asset, side and dates; paginate with limit (default 100) and offset.", { query: investmentTxFiltersSchema.extend({ limit: investmentTxFiltersSchema.shape.limit.default(100) }), project: (rows: Row[]) => rows.map(({ ticker, cashAccount, ...tx }) => ({ ...tx, asset: ticker?.symbol, assetName: ticker?.name, currency: ticker?.currency, account: cashAccount?.name })) }),
  t("wealth", "write", "create_investment_transaction", "POST", "/investment-transactions", "Record a BUY or SELL of an asset (tickerId from list_assets) settled on a broker account (cashAccountId from list_accounts).", { body: createInvestmentTxSchema }),
  t("wealth", "write", "update_investment_transaction", "PUT", "/investment-transactions/:id", "Edit a buy or sell movement.", { body: updateInvestmentTxSchema }),
  t("wealth", "delete", "delete_investment_transaction", "DELETE", "/investment-transactions/:id", "Delete a buy or sell movement."),
  t("wealth", "read", "list_assets", "GET", "/tickers", "Assets (tickers) the user tracks: symbol, name, type, currency and how many prices are stored. Prices and values are in list_holdings."),
  t("wealth", "read", "search_assets", "GET", "/tickers/search", "Search the market for a ticker, name or ISIN.", { query: tickerSearchSchema }),
  t("wealth", "write", "add_asset", "POST", "/tickers", "Track a market asset found with search_assets.", { body: addAssetSchema }),
  t("wealth", "write", "add_manual_asset", "POST", "/tickers/manual", "Track an asset without a market price (priced by hand).", { body: addManualAssetSchema }),
  t("wealth", "write", "rename_asset", "PATCH", "/tickers/:id", "Rename an asset.", { body: renameTickerSchema }),
  t("wealth", "write", "set_asset_price", "POST", "/tickers/:id/price", "Set the price of a manual asset.", { body: setManualPriceSchema }),
  t("wealth", "delete", "delete_asset", "DELETE", "/tickers/:id", "Stop tracking an asset."),
  t("wealth", "read", "list_pension_funds", "GET", "/pension", "Pension funds with contributions, unit values and valuations."),
  t("wealth", "write", "create_pension_fund", "POST", "/pension/funds", "Create a pension fund.", { body: createPensionFundSchema }),
  t("wealth", "write", "update_pension_fund", "PUT", "/pension/funds/:id", "Edit a pension fund.", { body: updatePensionFundSchema }),
  t("wealth", "write", "add_pension_valuation", "POST", "/pension/funds/:fundId/valuations", "Record a fund valuation.", { body: pensionValuationSchema }),
  t("wealth", "write", "update_pension_valuation", "PUT", "/pension/valuations/:id", "Edit a valuation.", { body: updatePensionValuationSchema }),
  t("wealth", "write", "add_pension_contribution", "POST", "/pension/funds/:fundId/contributions", "Record a contribution to a fund.", { body: pensionContributionSchema }),
  t("wealth", "write", "update_pension_contribution", "PUT", "/pension/contributions/:id", "Edit a contribution.", { body: updatePensionContributionSchema }),
  t("wealth", "write", "add_pension_unit_prices", "POST", "/pension/funds/:fundId/prices", "Record unit values of a fund.", { body: pensionUnitPricesSchema }),
  t("wealth", "write", "update_pension_unit_price", "PUT", "/pension/prices/:id", "Edit a unit value.", { body: updatePensionUnitPriceSchema }),
  t("wealth", "delete", "delete_pension_fund", "DELETE", "/pension/funds/:id", "Delete a pension fund."),
  t("wealth", "delete", "delete_pension_valuation", "DELETE", "/pension/valuations/:id", "Delete a valuation."),
  t("wealth", "delete", "delete_pension_contribution", "DELETE", "/pension/contributions/:id", "Delete a contribution."),
  t("wealth", "delete", "delete_pension_unit_price", "DELETE", "/pension/prices/:id", "Delete a unit value."),
  // CSV imports: `csv` is read and checked here (imports.ts); nothing is written unless every line is valid.
  t("activity", "write", "import_transactions", "POST", "/expenses/import/commit", "Income and expense movements. Columns: date, amount, direction, category, note.", { shape: csv("date,amount,direction,category,note\n2026-01-31,12.50,EXPENSE,groceries,weekly shop #family\n2026-01-27,2100,INCOME,salary,"), run: importTransactions }),
  t("wealth", "write", "import_investment_transactions", "POST", "/investment-transactions/import/commit", "Buy and sell movements. Columns: date, side, asset, account, quantity, price, fee, note.", { shape: csv("date,side,asset,account,quantity,price,fee,note\n2026-01-15,BUY,VWCE.DE,Directa,3,128.70,1.50,monthly plan"), run: importInvestmentTransactions }),
  t("wealth", "write", "import_balance_snapshots", "POST", "/snapshots/import/commit", "Dated balances of accounts and debts. Columns: date, then one column per account or debt.", { shape: csv("date,Banca Intesa,Revolut,Mutuo casa\n2026-01-31,5400.00,850.00,98000\n2026-02-28,5650.20,,97500"), run: importBalanceSnapshots }),
  t("wealth", "write", "import_pension_contributions", "POST", "/pension/funds/:fundId/contributions/import", "Contributions paid into a pension fund. Columns: date, tfr, employee, employer, note.", { shape: csv("date,tfr,employee,employer,note\n2026-01-31,152.30,45.00,45.00,January payslip"), run: importPensionContributions }),
  t("wealth", "write", "import_pension_valuations", "POST", "/pension/funds/:fundId/valuations/import", "Position values of a pension fund. Columns: date, value, units, note.", { shape: csv("date,value,units,note\n2026-01-31,25430.12,1012.4567,member area"), run: importPensionValuations }),
  t("wealth", "write", "import_pension_unit_prices", "POST", "/pension/funds/:fundId/prices", "Month-end unit values of a pension fund. Columns: date, price.", { shape: csv("date,price\n2026-01-31,25.118\n2026-02-28,25.304"), run: importPensionUnitPrices }),
  t("wealth", "read", "list_rebalance_groups", "GET", "/rebalance-groups", "Target allocation groups with current vs target weights."),
  t("wealth", "write", "create_rebalance_group", "POST", "/rebalance-groups", "Create a target allocation group.", { body: createRebalanceGroupSchema }),
  t("wealth", "write", "update_rebalance_group", "PUT", "/rebalance-groups/:id", "Edit a target allocation group.", { body: updateRebalanceGroupSchema }),
  t("wealth", "delete", "delete_rebalance_group", "DELETE", "/rebalance-groups/:id", "Delete a target allocation group."),
  t("wealth", "read", "list_pillars", "GET", "/pillars", "The four portfolio pillars and their assets."),
  t("wealth", "write", "set_pillar", "PUT", "/pillars/:position", "Configure the pillar at a position (1-4).", { body: upsertPillarSchema }),

  // Insights: dashboards, matrices, forecasts, settings (notifications are Activity: they carry movements).
  t("insights", "read", "get_dashboard", "GET", "/dashboard", "Overview: net worth, monthly cash flow series for the last N months, allocation.", { query: dashboardQuerySchema, project: projectDashboard }),
  t("insights", "read", "net_worth_history", "GET", "/dashboard/networth-history", "Net worth and its parts over time (default one point per month).", { shape: seriesShape("month"), project: sampled("date") }),
  t("wealth", "read", "asset_matrix", "GET", "/dashboard/asset-matrix", "Month-by-account matrix of asset and debt values (names each account and position, so it is Wealth)."),
  t("wealth", "read", "asset_return_matrix", "GET", "/dashboard/asset-return-matrix", "Month-by-asset matrix of returns (names each asset, so it is Wealth)."),
  t("insights", "read", "cashflow_matrix", "GET", "/dashboard/cashflow-matrix", "Month-by-category matrix of income and expenses."),
  t("insights", "read", "get_analysis", "GET", "/analysis", "Latest financial forecast: headline numbers, assumptions, interpretation and p10/p50/p90/mean bands (default one point per year of horizon).", { shape: seriesShape("year"), project: projectAnalysis }),
  t("insights", "write", "refresh_analysis", "POST", "/analysis/refresh", "Queue a new financial forecast."),
  t("activity", "read", "list_notifications", "GET", "/notifications", "Notifications, newest first, with the unread count.", { project: (data: Row) => ({ ...data, items: data.items?.map(({ url: _url, createdAt, ...item }: Row) => ({ ...item, date: createdAt })) }) }),
  t("activity", "write", "mark_notification_read", "PATCH", "/notifications/:id/read", "Mark one notification read."),
  t("activity", "write", "mark_all_notifications_read", "POST", "/notifications/read-all", "Mark every notification read."),
  t("insights", "read", "get_settings", "GET", "/settings", "Base currency and language."),
];

/** Whether the scopes let a token use a tool: write includes read, delete needs write plus "delete". */
export function allows(scopes: readonly string[], tool: Pick<McpRoute, "area" | "level">): boolean {
  const write = scopes.includes(`${tool.area}:write`);
  if (tool.level === "read") return write || scopes.includes(`${tool.area}:read`);
  if (tool.level === "write") return write;
  return write && scopes.includes("delete");
}

/** Path parameter names of a tool path, e.g. ["id"] for "/expenses/:id". */
export function pathParams(path: string): string[] {
  return [...path.matchAll(/:(\w+)/g)].map((m) => m[1]);
}

// Strict formats keep an argument from naming a sibling static route
// (DELETE /debts/:id with id "snapshots" would hit the bulk delete).
const PATH_PARAMS: Record<string, z.ZodType> = {
  id: z.cuid(),
  fundId: z.cuid(),
  category: cashCategorySchema,
  position: z.enum(["1", "2", "3", "4"]),
};

/** The tool's argument schema: path params, then query fields or a `data` body. */
export function inputSchema(tool: McpRoute): z.ZodObject {
  const params = Object.fromEntries(pathParams(tool.path).map((p) => [p, PATH_PARAMS[p] ?? z.string().min(1)]));
  return z.object({
    ...params,
    ...(tool.query?.shape ?? {}),
    ...(tool.shape?.shape ?? {}),
    ...(tool.body ? { data: tool.body } : {}),
  });
}
