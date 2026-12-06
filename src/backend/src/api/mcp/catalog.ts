import { z } from "zod";
import type { McpArea } from "../../schemas/index.ts";
import { ROUTES, inputSchema, type McpLevel, type McpRoute } from "./tools.ts";

// What a client sees: a few tools per area, each sending a call to one of the routes in tools.ts
// by an `entity` (or `kind`, `action`…) argument. A tool keeps one area and one level, so the
// scopes of a token still decide tool by tool what it lists and may call.

type JsonSchema = Record<string, any>;

export type McpTool = {
  name: string;
  area: McpArea;
  level: McpLevel;
  description: string;
  routes: McpRoute[];
  /** The route a call goes to, or a sentence saying which argument is missing or wrong. */
  pick: (args: Record<string, unknown>) => McpRoute | string;
  inputSchema: { type: "object"; [key: string]: unknown };
};

const LIST = "from the matching list tool";
const NOTE = "Free text, at most 280 characters; null clears it.";
const CURRENCY = "ISO 4217 code, e.g. EUR.";
const SNAPSHOT_DATE =
  "Day the value refers to, YYYY-MM-DD (default today; not in the future). A past day adds or corrects history.";

/**
 * What every argument means, by `tool.field`, `tool.branch.field`, `route.field` or plain `field`
 * (first match wins).
 * Loading the module fails when a field of any tool has no entry: a model never guesses a field.
 */
const FIELD_DOCS: Record<string, string> = {
  // Ids
  "save_activity.id": `Id of the existing record to edit (${LIST}). Omit it to create a new one.`,
  "save_wealth.id": `Id of the existing record to edit (${LIST}). Omit it to create a new one.`,
  "save_pension.id": "Id of the existing fund, valuation, contribution or unit value to edit (list_wealth entity=pension_funds). Omit it to create a new one.",
  "save_asset.id": "Asset id (list_wealth entity=assets). Required for rename and set_price.",
  "delete_activity.id": `Id of the record to delete (${LIST}).`,
  "delete_wealth.id": "Id of the record to delete: from list_wealth, list_investment_transactions, or wealth_history for a snapshot.",
  "find_transactions.id": "Return only the movement with this id. Send it alone: a filter beside it is refused.",
  "mark_notifications_read.id": "Notification to mark read (list_activity entity=notifications).",
  "mark_notifications_read.all": "true marks every notification read. Required when id is not given; not with id.",
  "save_pension.fundId": "Pension fund id (list_wealth entity=pension_funds). Required to add a valuation, a contribution or unit values; not used with id.",
  "import_wealth_csv.fundId": "Pension fund id (list_wealth entity=pension_funds). Required for the three pension kinds.",
  "delete_balance_history.category": "Account category whose whole balance history is deleted: LIQUIDITY, CREDIT or OTHER_ASSET. Required for account_category.",
  position: "Pillar slot, 1 to 4.",

  // Movements, categories, recurring rules
  amount: "Positive amount in the base currency (get_settings); direction gives the sign.",
  direction: "INCOME (money in) or EXPENSE (money out).",
  categoryId: "Category id (list_activity entity=categories); pick one whose kind equals direction (it is not checked). null or omitted for none.",
  date: "Day of the movement, YYYY-MM-DD.",
  note: "Free text, at most 280 characters; words starting with # are tags (\"dinner #travel\"). null clears it.",
  "save_activity.category.name": "Category name, at most 60 characters; stored lowercase, unique per kind.",
  kind: "INCOME or EXPENSE: which movements use the category.",
  emoji: "One emoji shown beside the name.",
  intervalUnit: "Unit of the repetition: DAY, WEEK or MONTH.",
  intervalCount: "Every how many units, 1 to 365: 1 MONTH is monthly, 2 WEEK every two weeks.",
  startDate: "First occurrence, YYYY-MM-DD.",
  endMode: "NEVER (default), AFTER_OCCURRENCES (then maxOccurrences is required) or ON_DATE (then endDate is required).",
  maxOccurrences: "How many times the rule runs, 1 to 1000; only with endMode AFTER_OCCURRENCES.",
  endDate: "Last day the rule can run, YYYY-MM-DD; only with endMode ON_DATE.",
  enabled: "false pauses the rule, true resumes it (default true).",

  // Accounts and debts
  "save_wealth.account.name": "Account name, at most 80 characters.",
  "save_wealth.account.type": 'Send "BROKER" for an investment account (it holds positions and settles buys and sells; its balance is not counted as cash). Omit otherwise: it follows category.',
  category: "LIQUIDITY (spendable money: bank, cash, cards; default for a new account), CREDIT (money owed to the user) or OTHER_ASSET (property, vehicles, valuables valued by hand).",
  currency: CURRENCY,
  balance: "Balance in the account's currency, recorded as the snapshot of snapshotDate (default 0 for a new account).",
  snapshotDate: SNAPSHOT_DATE,
  "save_wealth.account.note": NOTE,
  "save_wealth.debt.name": "Debt name, at most 80 characters.",
  "save_wealth.debt.type": "Free label of the kind of debt, e.g. LOAN or MORTGAGE (default LOAN for a new debt).",
  "save_wealth.debt.amount": "Amount still owed, zero or more, in the debt's currency; recorded as the snapshot of snapshotDate.",
  "save_wealth.debt.note": NOTE,

  // Positions, buys and sells, assets
  tickerId: "Asset id (list_wealth entity=assets); track a new one with save_asset. It cannot change when editing.",
  quantity: "Units, above zero (fractions allowed, up to 10 decimals).",
  avgCost: "Average purchase price of one unit, in the asset's currency.",
  cashAccountId: "Id of the account the trade settles on (list_wealth entity=accounts); normally one of type BROKER.",
  "save_wealth.holding.cashAccountId": "Id of the broker account holding the position (list_wealth entity=accounts); null for none (omitted when editing keeps the current one).",
  "save_wealth.investment_transaction.date": "Trade day, YYYY-MM-DD.",
  side: "BUY or SELL.",
  price: "Price of one unit, in the asset's currency.",
  fee: "Commission paid, in the asset's currency (default 0); it adds to the cost of a buy.",
  "save_wealth.investment_transaction.note": NOTE,
  "save_wealth.rebalance_group.name": "Group name, at most 80 characters.",
  symbol: "Ticker exactly as search_assets returns it, e.g. VWCE.DE or BTC-USD.",
  "save_asset.create_manual.symbol": "Short code you choose for the asset, at most 32 characters.",
  type: "EQUITY, ETF, CRYPTO, BOND or COMMODITY.",
  isin: "12-character ISIN, optional.",
  "save_asset.create_manual.name": "Display name, at most 120 characters.",
  "save_asset.rename.name": "New display name, at most 120 characters (symbol and ISIN stay).",
  "save_asset.create_manual.price": "Current price of one unit, in the asset's currency.",
  "save_asset.set_price.price": "New price of one unit of a manual asset, in its currency.",
  "save_asset.set_price.date": "Day of the price, YYYY-MM-DD (default today).",

  // Pension
  "save_pension.fund.name": 'Fund name, at most 80 characters, e.g. "Fon.Te. Dinamico".',
  "save_pension.fund.currency": `${CURRENCY} Default EUR for a new fund.`,
  "save_pension.fund.note": NOTE,
  "save_pension.valuation.date": "Day of the statement, YYYY-MM-DD, usually a month end. One valuation per date: adding an existing date replaces it.",
  value: "Value of the whole position on that date, in the fund's currency.",
  units: "Units (quote) held on that date, up to 10 decimals; null or omitted when unknown.",
  "save_pension.valuation.note": NOTE,
  "save_pension.contribution.date": "Day the contribution was paid, YYYY-MM-DD (the payslip month end is fine).",
  tfr: "TFR share paid in, zero or more (default 0). A new contribution needs tfr + employee + employer above 0.",
  employee: "Employee's own share, zero or more (default 0).",
  employer: "Employer's share, zero or more (default 0).",
  "save_pension.contribution.note": NOTE,
  prices: "Unit values to add (no id), 1 to 600 items of { date, price }; an existing date is replaced.",
  "prices.date": "Day of the unit value, YYYY-MM-DD, usually a month end.",
  "prices.price": "Value of one unit, above zero.",
  "save_pension.unit_price.date": "New day of the unit value being edited (with id), YYYY-MM-DD.",
  "save_pension.unit_price.price": "New value of the unit value being edited (with id), above zero.",

  // Target portfolio
  targetPct: "Target weight of the group in the portfolio, 0 to 100 (percent).",
  thresholdPct: "How many percentage points the weight may drift from the target before a BUY or SELL hint shows (default 5).",
  tickerIds: "Asset ids in the group (list_wealth entity=assets), 1 to 50; the list replaces the current one.",
  "set_pillar.name": "Pillar name, at most 80 characters.",
  members: "Everything in the pillar, at most 100 items; each has exactly one of cashAccountId or tickerId. The list replaces the current members.",
  "members.cashAccountId": "An account in the pillar (list_wealth entity=accounts).",
  "members.tickerId": "An asset in the pillar (list_wealth entity=assets).",

  // Reads
  search: "Text to find in the note or the category name.",
  from: "First day to include, YYYY-MM-DD.",
  to: "Last day to include, YYYY-MM-DD.",
  "find_transactions.categoryId": "Only movements of this category (list_activity entity=categories).",
  "summarize_transactions.categoryId": "Only movements of this category (list_activity entity=categories).",
  "find_transactions.direction": "Only INCOME or only EXPENSE.",
  "summarize_transactions.direction": "Only INCOME or only EXPENSE.",
  "find_transactions.limit": "Rows to return, 1 to 5000 (default 50).",
  "list_investment_transactions.limit": "Rows to return, 1 to 5000 (default 100).",
  offset: "Rows to skip, for the next page.",
  "list_activity.kind": "Only INCOME or only EXPENSE categories.",
  "list_investment_transactions.tickerId": "Only movements of this asset (list_wealth entity=assets).",
  "list_investment_transactions.side": "Only BUY or only SELL.",
  months: "How many trailing months of cash flow to return, 1 to 60.",
  "holding_returns.from": "Day the returns are measured from, YYYY-MM-DD (default each position's first purchase).",
  q: "Ticker, name or ISIN to search for.",
  "search_assets.type": "Only this kind of asset: EQUITY, ETF, CRYPTO, BOND or COMMODITY.",
};

const CSV_RULES =
  "The csv argument is the table as text: a header row with the column names, then one row per record, separated by commas, semicolons or tabs (quote a cell that contains the separator). Use only the columns listed: any other column name is refused. Dates are YYYY-MM-DD, numbers like 1234.56 without thousands separators (amounts of money with at most two decimals), an empty cell means no value. Every line is checked first: if one is wrong nothing is written and the answer lists \"line N: why\".";

const ROUTE_BY_NAME = new Map(ROUTES.map((route) => [route.name, route]));
const CONSTRAINTS = ["minLength", "maxLength", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minItems", "maxItems"];

/** JSON Schema of a route's arguments; dates (coerced by the routes) travel as YYYY-MM-DD strings. */
function routeSchema(route: McpRoute): JsonSchema {
  return z.toJSONSchema(inputSchema(route), {
    io: "input",
    unrepresentable: "any",
    override: (ctx) => {
      if (ctx.zodSchema._zod.def.type === "date") Object.assign(ctx.jsonSchema, { type: "string", format: "date" });
    },
  });
}

/** One place a field is used; `edits` is the branch's second route, the one taking `id`. */
type Use = { label: string; route: McpRoute; schema: JsonSchema; required: boolean; edits: boolean };
/** [what the branch is, its route, the route that edits an existing record (when `id` is given)] */
type Branch = [doc: string, route: string, update?: string];

function build(
  name: string,
  description: string,
  /** The argument choosing the branch; null for a tool with one route or its own `pick`. */
  selector: string | null,
  branches: Record<string, Branch>,
  options: { fallback?: string; pick?: McpTool["pick"]; extra?: Record<string, JsonSchema> } = {},
): McpTool {
  const members = Object.entries(branches).map(([label, [doc, ...names]]) => ({
    label,
    doc,
    routes: names.map((routeName) => {
      const route = ROUTE_BY_NAME.get(routeName!);
      if (!route) throw new Error(`MCP tool ${name}: no route ${routeName}`);
      return route;
    }),
  }));
  const routes = members.flatMap((member) => member.routes);
  const { area, level } = routes[0];
  if (routes.some((route) => route.area !== area || route.level !== level)) {
    throw new Error(`MCP tool ${name} mixes areas or levels: its scopes would not be one`);
  }

  const top = new Map<string, Use[]>();
  const data = new Map<string, Use[]>();
  const add = (map: Map<string, Use[]>, field: string, use: Use) => map.set(field, [...(map.get(field) ?? []), use]);
  for (const { label, routes: branchRoutes } of members) {
    branchRoutes.forEach((route, index) => {
      const schema = routeSchema(route);
      for (const [field, fieldSchema] of Object.entries<JsonSchema>(schema.properties ?? {})) {
        if (field !== "data") {
          add(top, field, { label, route, schema: fieldSchema, required: (schema.required ?? []).includes(field), edits: index > 0 });
          continue;
        }
        for (const [key, keySchema] of Object.entries<JsonSchema>(fieldSchema.properties ?? {})) {
          add(data, key, { label, route, schema: keySchema, required: (fieldSchema.required ?? []).includes(key), edits: index > 0 });
        }
      }
    });
  }

  const labels = members.map((member) => member.label);
  const property = (field: string, uses: Use[], inData: boolean): JsonSchema => {
    const bare = (schema: JsonSchema) => {
      const { description: _description, default: _default, ...rest } = schema;
      return rest;
    };
    const same = new Set(uses.map((use) => JSON.stringify(bare(use.schema)))).size === 1;
    const base = bare(uses[0].schema);
    // The same field with other limits in another branch: the route checks the exact ones.
    if (!same) for (const key of CONSTRAINTS) delete base[key];
    for (const [key, nested] of Object.entries<JsonSchema>(base.items?.properties ?? {})) {
      const doc = FIELD_DOCS[`${field}.${key}`];
      if (!doc) throw new Error(`MCP tool ${name}: no description for ${field}.${key}`);
      nested.description = doc;
    }
    const docs = new Map<string, string[]>();
    for (const use of uses) {
      const doc =
        FIELD_DOCS[`${name}.${field}`] ??
        FIELD_DOCS[`${name}.${use.label}.${field}`] ??
        FIELD_DOCS[`${use.route.name}.${field}`] ??
        use.schema.description ??
        FIELD_DOCS[field];
      if (!doc) throw new Error(`MCP tool ${name}: no description for ${use.route.name}.${field}`);
      if (!docs.get(doc)?.includes(use.label)) docs.set(doc, [...(docs.get(doc) ?? []), use.label]);
    }
    const used = [...new Set(uses.map((use) => use.label))];
    let text: string;
    if (!selector || (docs.size === 1 && used.length === labels.length) || FIELD_DOCS[`${name}.${field}`]) text = [...docs.keys()][0];
    else if (docs.size === 1) text = `${[...docs.keys()][0]} Only for ${used.join(", ")}.`;
    else text = [...docs].map(([doc, of]) => `For ${of.join(", ")}: ${doc}`).join([...docs.keys()].some((doc) => doc.includes("\n")) ? "\n\n" : " ");
    if (inData) {
      // A branch with an editing route creates without `id`: "a new X". Most edits take any subset.
      const twoRoutes = (label: string) => members.find((member) => member.label === label)!.routes.length > 1;
      const labelsOf = (wanted: (use: Use) => boolean) => [...new Set(uses.filter(wanted).map((use) => use.label))];
      const creating = labelsOf((use) => use.required && !use.edits);
      const editing = labelsOf((use) => use.required && use.edits);
      if (!selector && creating.length) text += " Required.";
      else if (creating.length) text += ` Required for ${creating.map((label) => (twoRoutes(label) ? `a new ${label}` : label)).join(", ")}.`;
      if (editing.length) text += ` Also required when editing ${editing.join(", ")}.`;
    }
    return { ...base, description: text };
  };

  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  if (selector) {
    properties[selector] = {
      type: "string",
      enum: labels,
      description: members.map((member) => `${member.label}: ${member.doc}`).join(" · "),
    };
    if (!options.fallback) required.push(selector);
  }
  for (const [field, uses] of top) {
    properties[field] = property(field, uses, false);
    // Required at the top when every branch needs it (the id of a delete, the csv of an import).
    const everywhere = labels.every((label) => uses.some((use) => use.label === label && use.required && !use.edits));
    if (!options.pick && everywhere) required.push(field);
  }
  if (data.size) {
    const single = routes.length === 1;
    properties.data = {
      type: "object",
      description: single
        ? "The fields of the record."
        : "The fields of the record. For a new record send every field marked required for it; when editing (id given) send only the fields to change. A field of another branch is refused.",
      properties: Object.fromEntries([...data].map(([field, uses]) => [field, property(field, uses, true)])),
      ...(single ? { required: [...data].filter(([, uses]) => uses[0].required).map(([field]) => field) } : {}),
      additionalProperties: false,
    };
    if (routes.every((route) => route.body)) required.push("data");
  }
  Object.assign(properties, options.extra);

  const pick: McpTool["pick"] =
    options.pick ??
    ((args) => {
      const chosen = selector ? (args[selector] ?? options.fallback) : labels[0];
      const label = typeof chosen === "string" ? chosen : ""; // ["account"] is not "account"
      const member = members.find((candidate) => candidate.label === label);
      if (!member) return `${selector} must be one of: ${labels.join(", ")}`;
      return member.routes[1] && args.id != null ? member.routes[1] : member.routes[0];
    });
  return { name, area, level, description, routes, pick, inputSchema: { type: "object", properties, required } };
}

/** A tool that is one route, under the route's own name and description unless given. */
const one = (routeName: string, name = routeName, description = ROUTE_BY_NAME.get(routeName)?.description ?? "") =>
  build(name, description, null, { "": ["", routeName] });

const route = (routeName: string) => ROUTE_BY_NAME.get(routeName)!;
const SAVE = "Without id a new record is created; with id only the fields sent in data change.";

export const MCP_TOOLS: McpTool[] = [
  // Activity: income and expense movements, categories, recurring rules, notifications.
  build(
    "find_transactions",
    "Income and expense movements, newest first. Filter by text (note or category), dates, category or direction; paginate with limit (default 50) and offset; or pass id for one movement. For totals use summarize_transactions; by month and category use cashflow_matrix.",
    null,
    { list: ["", "list_transactions"], one: ["", "get_transaction"] },
    { pick: (args) => route(args.id != null ? "get_transaction" : "list_transactions") },
  ),
  build(
    "summarize_transactions",
    "Totals of the movements matching the filters, or the #tags used in their notes, without listing them.",
    "by",
    {
      total: ["income, expenses and net (default)", "summarize_transactions"],
      tag: ["#tags used in the notes, with counts", "list_transaction_tags"],
    },
    { fallback: "total" },
  ),
  build("list_activity", "What movements are organised with: categories, recurring rules, notifications.", "entity", {
    categories: ["movement categories with their kind and emoji", "list_categories"],
    recurring: ["recurring movement rules with their schedule and next date", "list_recurring"],
    notifications: ["notifications, newest first, with the unread count", "list_notifications"],
  }),
  build("save_activity", `Create or edit a movement, a category or a recurring rule. ${SAVE}`, "entity", {
    transaction: ["one income or expense movement", "create_transaction", "update_transaction"],
    category: ["a category movements are filed under", "create_category", "update_category"],
    recurring: ["a rule that books the same movement on a schedule", "create_recurring", "update_recurring"],
  }),
  build(
    "mark_notifications_read",
    "Mark one notification read (id), or every notification (all: true).",
    null,
    { one: ["", "mark_notification_read"], all: ["", "mark_all_notifications_read"] },
    {
      pick: (args) =>
        args.id != null && args.all === true
          ? "Pass id or all, not both"
          : args.id != null
            ? route("mark_notification_read")
            : args.all === true
            ? route("mark_all_notifications_read")
            : "Pass id for one notification, or all: true for every one",
      extra: { all: { type: "boolean", description: FIELD_DOCS["mark_notifications_read.all"] } },
    },
  ),
  build("delete_activity", "Delete one movement, category or recurring rule by id. It cannot be undone.", "entity", {
    transaction: ["a movement", "delete_transaction"],
    category: ["a category (its movements stay, uncategorised)", "delete_category"],
    recurring: ["a recurring rule (movements already booked stay)", "delete_recurring"],
  }),
  one("delete_unused_categories"),
  one(
    "import_transactions",
    "import_transactions_csv",
    `Import many income and expense movements in one call. ${CSV_RULES} Columns: date (required), amount (required, positive), direction (required: INCOME or EXPENSE), category (its name; created when missing), note (text; #words are tags). A row equal to an existing movement is skipped, so the same file can be sent again. At most 5000 rows per call.`,
  ),

  // Wealth: accounts, debts, investments, pension, target portfolio.
  build("list_wealth", "What the user owns and owes, as it is now.", "entity", {
    accounts: ["accounts (liquidity, credits, other assets, brokers) with current balances", "list_accounts"],
    debts: ["debts with the amount still owed", "list_debts"],
    holdings: ["investment positions: quantity, cost, value, gain", "list_holdings"],
    assets: ["tracked assets (tickers): symbol, name, type, currency", "list_assets"],
    pension_funds: ["pension funds with contributions, valuations, unit values and returns", "list_pension_funds"],
    rebalance_groups: ["target allocation groups, current against target weight", "list_rebalance_groups"],
    pillars: ["the four portfolio pillars and what is in each", "list_pillars"],
  }),
  one("list_investment_transactions"),
  build(
    "wealth_history",
    "How balances and the portfolio moved over time: one point per period (interval, default month), within from/to.",
    "entity",
    {
      account_snapshots: ["balance of each account; the last 12 months unless from/to are given; cashAccountId for one account", "list_account_snapshots"],
      debt_snapshots: ["amount owed on each debt; the last 12 months unless from/to are given; debtId for one debt", "list_debt_snapshots"],
      portfolio: ["value, invested capital and net contributions of the investments", "holdings_history"],
    },
  ),
  one("holdings_benchmark"),
  one("holding_returns"),
  build("wealth_matrix", "Month-by-row tables of the user's wealth.", "kind", {
    assets: ["value of every account, position and debt, month by month", "asset_matrix"],
    returns: ["price and yearly return of every asset, month by month", "asset_return_matrix"],
  }),
  one("search_assets"),
  build("save_wealth", `Create or edit an account, a debt, a position, a buy or sell, or a target allocation group. ${SAVE} The exception is a buy or sell, which is replaced whole.`, "entity", {
    account: ["a bank, cash, card or broker account, a credit, or another asset valued by hand; a new balance becomes the snapshot of snapshotDate", "create_account", "update_account"],
    debt: ["a loan or mortgage; a new amount becomes the snapshot of snapshotDate", "create_debt", "update_debt"],
    holding: ["a position entered directly, without a buy movement", "create_holding", "update_holding"],
    investment_transaction: ["a BUY or SELL of an asset on a broker account; the position is recomputed. Editing one replaces it whole: send every field again, fee and note included (the asset cannot change)", "create_investment_transaction", "update_investment_transaction"],
    rebalance_group: ["a group of assets with a target weight", "create_rebalance_group", "update_rebalance_group"],
  }),
  one("set_pillar"),
  build("save_asset", "Track an asset, or rename or reprice one already tracked.", "action", {
    track_market: ["start tracking a market asset found with search_assets (prices are downloaded)", "add_asset"],
    create_manual: ["start tracking an asset with no market price, priced by hand", "add_manual_asset"],
    rename: ["change the display name of an asset (needs id)", "rename_asset"],
    set_price: ["set the price of a manual asset (needs id)", "set_asset_price"],
  }),
  build("save_pension", `Create or edit a pension fund and what is recorded in it. ${SAVE} For many rows use import_wealth_csv.`, "entity", {
    fund: ["the pension fund itself", "create_pension_fund", "update_pension_fund"],
    valuation: ["the value of the position at a date, from the member area (new: needs fundId)", "add_pension_valuation", "update_pension_valuation"],
    contribution: ["money paid in, split into TFR, employee and employer shares (new: needs fundId)", "add_pension_contribution", "update_pension_contribution"],
    unit_price: ["the public value of one unit at a date (new: needs fundId and data.prices; edit: id with data.date or data.price)", "add_pension_unit_prices", "update_pension_unit_price"],
  }),
  build("delete_wealth", "Delete one record by id. It cannot be undone.", "entity", {
    account: ["an account with its balance history", "delete_account"],
    account_snapshot: ["one dated balance of an account", "delete_account_snapshot"],
    debt: ["a debt with its history", "delete_debt"],
    debt_snapshot: ["one dated amount of a debt", "delete_debt_snapshot"],
    holding: ["a position", "delete_holding"],
    investment_transaction: ["a buy or sell; the position is recomputed", "delete_investment_transaction"],
    asset: ["stop tracking an asset", "delete_asset"],
    pension_fund: ["a pension fund with everything recorded in it", "delete_pension_fund"],
    pension_valuation: ["one valuation", "delete_pension_valuation"],
    pension_contribution: ["one contribution", "delete_pension_contribution"],
    pension_unit_price: ["one unit value", "delete_pension_unit_price"],
    rebalance_group: ["a target allocation group", "delete_rebalance_group"],
  }),
  build("delete_balance_history", "Delete a whole balance history at once. It cannot be undone.", "target", {
    account_category: ["every snapshot of the accounts in one category (needs category)", "delete_account_snapshots_by_category"],
    all_debts: ["every snapshot of every debt", "delete_all_debt_snapshots"],
  }),
  build("import_wealth_csv", `Import many rows in one call. ${CSV_RULES} At most 5000 rows per call (600 for the pension kinds).`, "kind", {
    investment_transactions: [
      "buys and sells. Columns: date, side (BUY or SELL), asset (ticker symbol as in list_wealth entity=assets, or its id), account (name or id of the broker account), quantity, price (one unit, asset currency), all required; fee, note. A row with the same asset, date, side, quantity and price as an existing movement is skipped",
      "import_investment_transactions",
    ],
    balance_snapshots: [
      "dated balances. Columns: date, then one column per account or debt headed by its exact name or id; a cell is the balance (account; negative when overdrawn) or the amount owed (debt; no minus sign) that day, empty to skip. A date already recorded is replaced; a day in the future is refused. At most 20000 cells",
      "import_balance_snapshots",
    ],
    pension_contributions: [
      "money paid into a fund (needs fundId). Columns: date (required), tfr, employee, employer (at least one above 0), note. A row equal to a recorded contribution (same date, amounts and note) is skipped, so the same file can be sent again. The rows are saved together or not at all",
      "import_pension_contributions",
    ],
    pension_valuations: [
      "position values of a fund (needs fundId). Columns: date, value (required), units, note. A date already recorded is replaced. The rows are saved together or not at all",
      "import_pension_valuations",
    ],
    pension_unit_prices: [
      "month-end unit values of a fund (needs fundId). Columns: date, price (required, at most 6 decimals). A date already recorded is replaced",
      "import_pension_unit_prices",
    ],
  }),

  // Insights: overview, net worth, cash flow, forecast, settings (aggregates only).
  one("get_dashboard"),
  one("net_worth_history"),
  one("cashflow_matrix"),
  one("get_analysis"),
  one("refresh_analysis"),
  one("get_settings"),
];
