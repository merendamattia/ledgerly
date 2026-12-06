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

/** read: sees data · write: adds and edits (needs `<area>:write`) · delete: also needs the "delete" scope. */
type McpLevel = "read" | "write" | "delete";

export type McpTool = {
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
  /** Trims a successful response to what the token's scopes may see. */
  project?: (data: any, scopes: readonly string[]) => unknown;
};

// ponytail: every tool is a row pointing at an existing route; the route keeps
// validation, owner scoping and cache invalidation. Add a row to expose a route.
const t = (
  area: McpArea,
  level: McpLevel,
  name: string,
  method: McpTool["method"],
  path: string,
  description: string,
  schemas: Pick<McpTool, "query" | "body" | "project"> = {},
): McpTool => ({ area, level, name, method, path, description, ...schemas });

/**
 * Insights are aggregates: the dashboard's movement and position rows need the area that owns them.
 * An allowlist, so a field added to /dashboard later stays hidden until it is listed here.
 */
function projectDashboard(data: Record<string, any>, scopes: readonly string[]) {
  const canRead = (area: McpArea) => allows(scopes, { area, level: "read" });
  const { holdings, ...totals } = data.netWorth ?? {};
  return {
    netWorth: data.netWorth && { ...totals, ...(canRead("wealth") ? { holdings } : {}) },
    snapshots: data.snapshots,
    cashFlowMonth: data.cashFlowMonth,
    cashFlowSeries: data.cashFlowSeries,
    categoryBreakdown: data.categoryBreakdown,
    categoryBreakdownMonth: data.categoryBreakdownMonth,
    ...(canRead("activity") ? { recentTransactions: data.recentTransactions } : {}),
  };
}

export const MCP_TOOLS: McpTool[] = [
  // Activity: income and expense movements, categories, recurring rules.
  t("activity", "read", "list_transactions", "GET", "/expenses", "List income and expense movements, newest first. Filter by text (note/category), date range, category or direction; paginate with limit (default 100) and offset.", { query: transactionFiltersSchema.extend({ limit: transactionFiltersSchema.shape.limit.default(100) }) }),
  t("activity", "read", "get_transaction", "GET", "/expenses/:id", "One movement by id."),
  t("activity", "read", "summarize_transactions", "GET", "/expenses/summary", "Totals of income, expenses and net for the movements matching the filters.", { query: transactionSummaryQuerySchema }),
  t("activity", "read", "list_transaction_tags", "GET", "/expenses/tags", "#tags used in movement notes, with counts, for the filters.", { query: transactionTagsQuerySchema }),
  t("activity", "write", "create_transaction", "POST", "/expenses", "Record an income or expense. Amount is positive; direction says INCOME or EXPENSE. Use list_categories for categoryId.", { body: createTransactionSchema }),
  t("activity", "write", "update_transaction", "PUT", "/expenses/:id", "Edit a movement.", { body: updateTransactionSchema }),
  t("activity", "delete", "delete_transaction", "DELETE", "/expenses/:id", "Delete a movement."),
  t("activity", "read", "list_categories", "GET", "/categories", "Movement categories, optionally only INCOME or EXPENSE ones.", { query: z.object({ kind: categoryKindSchema.optional() }) }),
  t("activity", "write", "create_category", "POST", "/categories", "Create a category.", { body: createCategorySchema }),
  t("activity", "write", "update_category", "PUT", "/categories/:id", "Rename a category or change its emoji or kind.", { body: updateCategorySchema }),
  t("activity", "delete", "delete_category", "DELETE", "/categories/:id", "Delete a category."),
  t("activity", "delete", "delete_unused_categories", "DELETE", "/categories/unused", "Delete every category no movement uses."),
  t("activity", "read", "list_recurring", "GET", "/recurring-expenses", "Recurring movement rules with their schedule and next date."),
  t("activity", "write", "create_recurring", "POST", "/recurring-expenses", "Create a recurring movement rule.", { body: createRecurringSchema }),
  t("activity", "write", "update_recurring", "PUT", "/recurring-expenses/:id", "Edit a recurring rule.", { body: updateRecurringSchema }),
  t("activity", "delete", "delete_recurring", "DELETE", "/recurring-expenses/:id", "Delete a recurring rule."),

  // Wealth: accounts, debts, investments, pension, target portfolio.
  t("wealth", "read", "list_accounts", "GET", "/accounts", "Accounts (liquidity, credits, other assets) with current balances."),
  t("wealth", "read", "list_account_snapshots", "GET", "/accounts/snapshots", "Dated balance history of every account."),
  t("wealth", "write", "create_account", "POST", "/accounts", "Create an account with its opening balance.", { body: createAccountSchema }),
  t("wealth", "write", "update_account", "PUT", "/accounts/:id", "Edit an account; a new balance is recorded as the snapshot of snapshotDate (today by default).", { body: updateAccountSchema }),
  t("wealth", "delete", "delete_account", "DELETE", "/accounts/:id", "Delete an account."),
  t("wealth", "delete", "delete_account_snapshot", "DELETE", "/accounts/snapshots/:id", "Delete one balance snapshot."),
  t("wealth", "delete", "delete_account_snapshots_by_category", "DELETE", "/accounts/snapshots/categories/:category", `Delete every snapshot of one account category (${cashCategorySchema.options.join(", ")}).`),
  t("wealth", "read", "list_debts", "GET", "/debts", "Debts with their outstanding balance."),
  t("wealth", "read", "list_debt_snapshots", "GET", "/debts/snapshots", "Dated history of debt balances."),
  t("wealth", "write", "create_debt", "POST", "/debts", "Create a debt.", { body: createDebtSchema }),
  t("wealth", "write", "update_debt", "PUT", "/debts/:id", "Edit a debt or record its new balance.", { body: updateDebtSchema }),
  t("wealth", "delete", "delete_debt", "DELETE", "/debts/:id", "Delete a debt."),
  t("wealth", "delete", "delete_debt_snapshot", "DELETE", "/debts/snapshots/:id", "Delete one debt snapshot."),
  t("wealth", "delete", "delete_all_debt_snapshots", "DELETE", "/debts/snapshots", "Delete the whole debt balance history."),
  t("wealth", "read", "list_holdings", "GET", "/holdings", "Investment positions: quantity, cost, value, gain."),
  t("wealth", "read", "holdings_history", "GET", "/holdings/history", "Daily value of the investment portfolio."),
  t("wealth", "read", "holdings_benchmark", "GET", "/holdings/benchmark", "Portfolio performance against its benchmark."),
  t("wealth", "read", "holding_returns", "GET", "/holdings/returns", "Return of each position since a date (YYYY-MM-DD; default since first purchase).", { query: holdingReturnsQuerySchema }),
  t("wealth", "write", "create_holding", "POST", "/holdings", "Add a position directly (without a buy movement).", { body: createHoldingSchema }),
  t("wealth", "write", "update_holding", "PUT", "/holdings/:id", "Edit a position.", { body: updateHoldingSchema }),
  t("wealth", "delete", "delete_holding", "DELETE", "/holdings/:id", "Delete a position."),
  t("wealth", "read", "list_investment_transactions", "GET", "/investment-transactions", "Buy and sell movements, filterable by asset, side and dates.", { query: investmentTxFiltersSchema }),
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
  t("wealth", "write", "add_pension_valuation", "POST", "/pension/funds/:id/valuations", "Record a fund valuation.", { body: pensionValuationSchema }),
  t("wealth", "write", "update_pension_valuation", "PUT", "/pension/valuations/:id", "Edit a valuation.", { body: updatePensionValuationSchema }),
  t("wealth", "write", "add_pension_contribution", "POST", "/pension/funds/:id/contributions", "Record a contribution to a fund.", { body: pensionContributionSchema }),
  t("wealth", "write", "update_pension_contribution", "PUT", "/pension/contributions/:id", "Edit a contribution.", { body: updatePensionContributionSchema }),
  t("wealth", "write", "add_pension_unit_prices", "POST", "/pension/funds/:id/prices", "Record unit values of a fund.", { body: pensionUnitPricesSchema }),
  t("wealth", "write", "update_pension_unit_price", "PUT", "/pension/prices/:id", "Edit a unit value.", { body: updatePensionUnitPriceSchema }),
  t("wealth", "delete", "delete_pension_fund", "DELETE", "/pension/funds/:id", "Delete a pension fund."),
  t("wealth", "delete", "delete_pension_valuation", "DELETE", "/pension/valuations/:id", "Delete a valuation."),
  t("wealth", "delete", "delete_pension_contribution", "DELETE", "/pension/contributions/:id", "Delete a contribution."),
  t("wealth", "delete", "delete_pension_unit_price", "DELETE", "/pension/prices/:id", "Delete a unit value."),
  t("wealth", "read", "list_rebalance_groups", "GET", "/rebalance-groups", "Target allocation groups with current vs target weights."),
  t("wealth", "write", "create_rebalance_group", "POST", "/rebalance-groups", "Create a target allocation group.", { body: createRebalanceGroupSchema }),
  t("wealth", "write", "update_rebalance_group", "PUT", "/rebalance-groups/:id", "Edit a target allocation group.", { body: updateRebalanceGroupSchema }),
  t("wealth", "delete", "delete_rebalance_group", "DELETE", "/rebalance-groups/:id", "Delete a target allocation group."),
  t("wealth", "read", "list_pillars", "GET", "/pillars", "The four portfolio pillars and their assets."),
  t("wealth", "write", "set_pillar", "PUT", "/pillars/:position", "Configure the pillar at a position (1-4).", { body: upsertPillarSchema }),

  // Insights: dashboards, matrices, forecasts, settings (notifications are Activity: they carry movements).
  t("insights", "read", "get_dashboard", "GET", "/dashboard", "Overview: net worth, monthly cash flow series for the last N months, allocation.", { query: dashboardQuerySchema, project: projectDashboard }),
  t("insights", "read", "net_worth_history", "GET", "/dashboard/networth-history", "Net worth over time."),
  t("insights", "read", "asset_matrix", "GET", "/dashboard/asset-matrix", "Month-by-category matrix of asset values."),
  t("wealth", "read", "asset_return_matrix", "GET", "/dashboard/asset-return-matrix", "Month-by-asset matrix of returns (names each asset, so it is Wealth)."),
  t("insights", "read", "cashflow_matrix", "GET", "/dashboard/cashflow-matrix", "Month-by-category matrix of income and expenses."),
  t("insights", "read", "get_analysis", "GET", "/analysis", "Latest financial forecast and its interpretation."),
  t("insights", "write", "refresh_analysis", "POST", "/analysis/refresh", "Queue a new financial forecast."),
  t("activity", "read", "list_notifications", "GET", "/notifications", "Notifications, newest first, with the unread count."),
  t("activity", "write", "mark_notification_read", "PATCH", "/notifications/:id/read", "Mark one notification read."),
  t("activity", "write", "mark_all_notifications_read", "POST", "/notifications/read-all", "Mark every notification read."),
  t("insights", "read", "get_settings", "GET", "/settings", "Base currency and language."),
];

/** Whether the scopes let a token use a tool: write includes read, delete needs write plus "delete". */
export function allows(scopes: readonly string[], tool: Pick<McpTool, "area" | "level">): boolean {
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
  category: cashCategorySchema,
  position: z.enum(["1", "2", "3", "4"]),
};

/** The tool's argument schema: path params, then query fields or a `data` body. */
export function inputSchema(tool: McpTool): z.ZodObject {
  const params = Object.fromEntries(pathParams(tool.path).map((p) => [p, PATH_PARAMS[p] ?? z.string().min(1)]));
  return z.object({
    ...params,
    ...(tool.query?.shape ?? {}),
    ...(tool.body ? { data: tool.body } : {}),
  });
}
