import { expect, spyOn, test } from "bun:test";
import { MCP_TOOLS } from "../src/api/mcp/catalog.ts";
import { parseCsv } from "../src/api/mcp/imports.ts";
import { allows, compact, inputSchema, ROUTES, sampleSeries } from "../src/api/mcp/tools.ts";

function toolNamed(name: string) {
  const tool = ROUTES.find((entry) => entry.name === name);
  if (!tool) throw new Error(`Missing MCP route ${name}`);
  return tool;
}

function seriesTool(name: string) {
  const tool = toolNamed(name);
  const { project, shape } = tool;
  if (!project || !shape) throw new Error(`${name} must declare a shape and a projection`);
  return { project, shape, input: inputSchema(tool) };
}

test("compact removes null fields and row metadata recursively, keeping the database's 10-decimal precision", () => {
  expect(compact({
    userId: "owner",
    createdAt: "2026-01-03T00:00:00Z",
    note: null,
    date: "2026-01-03T00:00:00.000Z",
    requestedAt: "2026-01-03T12:34:56.000Z",
    rows: [{
      account: { name: "Savings", userId: "owner", updatedAt: "2026-01-03T12:00:00Z", note: null },
      values: ["2026-01-04T00:00:00Z", "2026-01-04T00:00:00.123Z", 12.345678, -0.00123456789, 0, false],
    }],
  })).toEqual({
    date: "2026-01-03",
    requestedAt: "2026-01-03T12:34:56.000Z",
    rows: [{
      account: { name: "Savings" },
      values: ["2026-01-04", "2026-01-04T00:00:00.123Z", 12.345678, -0.0012345679, 0, false],
    }],
  });
});

const yearEnd = { date: "2020-12-31", value: 1 };
const sunday = { date: "2021-01-03", value: 3 };
const monday = { date: "2021-01-04", value: 4 };
const tuesday = { date: "2021-01-05", value: 5 };
const february = { date: "2021-02-01", value: 6 };
const unsorted = [tuesday, { ...sunday, value: 2 }, february, yearEnd, sunday, monday];
const dayOf = (row: { date: string }) => row.date;

test.each([
  ["day", [yearEnd, sunday, monday, tuesday, february]],
  ["week", [sunday, tuesday, february]],
  ["month", [yearEnd, tuesday, february]],
  ["year", [yearEnd, february]],
] as const)("sampleSeries keeps the last row per %s in date order", (interval, expected) => {
  expect(sampleSeries(unsorted, { interval }, dayOf)).toEqual([...expected]);
});

test("sampleSeries applies inclusive date bounds before choosing a point for each period", () => {
  const args = { from: sunday.date, to: monday.date, interval: "week" } as const;
  expect(sampleSeries(unsorted, args, dayOf)).toEqual([sunday, monday]);
});

test.each(["asset_matrix", "asset_return_matrix"])("%s requires Wealth access", (name) => {
  const tool = toolNamed(name);
  expect(tool.area).toBe("wealth");
  expect(allows(["wealth:read"], tool)).toBe(true);
  expect(allows(["insights:read"], tool)).toBe(false);
});

test.each([
  ["list_account_snapshots", "month"],
  ["list_debt_snapshots", "month"],
  ["holdings_history", "month"],
  ["net_worth_history", "month"],
  ["get_analysis", "year"],
])("%s accepts a date range and sampling interval", (name, defaultInterval) => {
  const { shape, input } = seriesTool(name);
  const range = { from: "2026-01-01", to: "2026-03-31", interval: "week" };
  expect(shape.parse(range)).toEqual(range);
  expect(input.parse(range)).toEqual(range);
  expect(input.parse({})).toEqual({ interval: defaultInterval });
});

test.each([
  ["list_account_snapshots", "cashAccountId", "cashAccount", "account", "balance"],
  ["list_debt_snapshots", "debtId", "debt", "debt", "amount"],
] as const)("%s defaults to recent monthly snapshots per parent and supports an ID filter", (name, idKey, parent, label, amount) => {
  const { project, input } = seriesTool(name);
  const row = (date: string, parentId: string, value: number) => ({
    id: `${parentId}-${value}`,
    date,
    [idKey]: parentId,
    [parent]: { name: parentId === "first" ? "Primary" : "Secondary", currency: "EUR" },
    [amount]: value,
    note: "Recorded balance",
  });
  const old = row("2025-06-30T00:00:00.000Z", "first", 10);
  const cutoff = row("2025-07-01T00:00:00.000Z", "first", 20);
  const earlier = row("2026-06-03T00:00:00.000Z", "first", 30);
  const other = row("2026-06-10T00:00:00.000Z", "second", 40);
  const latest = row("2026-06-18T00:00:00.000Z", "first", 50);
  const rows = [latest, old, other, earlier, cutoff];

  const clock = spyOn(Date, "now").mockReturnValue(Date.parse("2026-07-01T12:00:00Z"));
  try {
    expect(project(rows, [], input.parse({}))).toEqual([
      { id: cutoff.id, date: cutoff.date, [idKey]: "first", [label]: "Primary", currency: "EUR", [amount]: 20, note: cutoff.note },
      { id: other.id, date: other.date, [idKey]: "second", [label]: "Secondary", currency: "EUR", [amount]: 40, note: other.note },
      { id: latest.id, date: latest.date, [idKey]: "first", [label]: "Primary", currency: "EUR", [amount]: 50, note: latest.note },
    ]);
    const filter = input.parse({ [idKey]: "first", to: "2025-06-30", interval: "day" });
    expect(project([other, old, row(old.date, "second", 60)], [], filter)).toEqual([
      { id: old.id, date: old.date, [idKey]: "first", [label]: "Primary", currency: "EUR", [amount]: 10, note: old.note },
    ]);
  } finally {
    clock.mockRestore();
  }
});

test("the 12-month snapshot window includes the same calendar date across a leap year", () => {
  const { project, input } = seriesTool("list_account_snapshots");
  const row = {
    date: "2024-01-15T00:00:00.000Z", cashAccountId: "savings", cashAccount: { name: "Savings" }, balance: 100,
  };
  const clock = spyOn(Date, "now").mockReturnValue(Date.parse("2025-01-15T12:00:00Z"));
  try {
    expect(project([row], [], input.parse({}))).toMatchObject([
      { date: row.date, account: "Savings", balance: 100 },
    ]);
    // On 29 February the window starts on the 28th of the year before, not on 1 March.
    clock.mockReturnValue(Date.parse("2024-02-29T12:00:00Z"));
    expect(project([{ ...row, date: "2023-02-28T00:00:00.000Z" }], [], input.parse({}))).toHaveLength(1);
  } finally {
    clock.mockRestore();
  }
});

test.each([
  ["holdings_history", { value: 200, invested: 180, netContributions: 170 }],
  ["net_worth_history", { totalValue: 325, cash: 125, investments: 200 }],
] as const)("%s returns the last monthly points within the requested range", (name, amounts) => {
  const { project, input } = seriesTool(name);
  const january = { date: "2026-01-20", ...amounts };
  const february = { date: "2026-02-28", ...amounts };
  const rows = [february, january, { date: "2026-01-11", ...amounts }, { date: "2026-01-31", ...amounts }];
  const args = input.parse({ to: "2026-01-20" });
  expect(project(rows, [], args)).toEqual([january]);
  expect(project(rows, [], input.parse({ from: "2026-01-20" }))).toEqual([
    { date: "2026-01-31", ...amounts }, february,
  ]);
});

test("get_analysis keeps p10, p50, p90 and mean from each year's last forecast point", () => {
  const { project, input } = seriesTool("get_analysis");
  const june = { date: "2026-06-30", p10: 90, p50: 100, p90: 130, mean: 105 };
  const december = { date: "2026-12-31", p10: 100, p50: 130, p90: 160, mean: 135 };
  const nextYear = { date: "2027-01-31", p10: 110, p50: 140, p90: 180, mean: 145 };
  const payload = {
    baseCurrency: "EUR",
    series: { netWorth: [nextYear, { ...december, p25: 115, p75: 145, min: 95, max: 170 }, june] },
    contributions: { netWorth: [
      { date: june.date, savings: 40, marketReturn: 10 },
      { date: december.date, savings: 80, marketReturn: 20 },
    ] },
  };
  const data = { generation: { status: "COMPLETED" }, forecast: { payload } };
  const result = project(data, [], input.parse({}));
  expect(result).toMatchObject({
    generation: data.generation,
    forecast: { baseCurrency: "EUR", contributions: {
      netWorth: [{ date: december.date, savings: 80, marketReturn: 20 }],
    } },
  });
  expect(result).toHaveProperty("forecast.series", { netWorth: [december, nextYear] });
});

test("holdings_benchmark takes only an interval, so its returns and beta match the series", () => {
  const tool = toolNamed("holdings_benchmark");
  expect(Object.keys(tool.shape?.shape ?? {})).toEqual(["interval"]);
  const series = [
    { date: "2026-01-10", portfolio: 100, benchmark: 100 },
    { date: "2026-01-31", portfolio: 104, benchmark: 101 },
  ];
  const result = tool.project!({ beta: 0.9, series }, [], inputSchema(tool).parse({})) as { series: unknown[] };
  expect(result.series).toEqual([series[1]]);
});

test("list_notifications keeps when each notification happened and drops the app link", () => {
  const tool = toolNamed("list_notifications");
  const item = { id: "n1", kind: "import", url: "/transactions?id=t1", createdAt: "2026-02-03T10:11:12.000Z" };
  expect(compact(tool.project!({ unread: 1, items: [item] }, [], {}))).toEqual({
    unread: 1,
    items: [{ id: "n1", kind: "import", date: "2026-02-03T10:11:12.000Z" }],
  });
});

test("the catalogue stays small, reaches every route once and describes every argument", () => {
  expect(MCP_TOOLS.length).toBeLessThanOrEqual(30);
  const reached = MCP_TOOLS.flatMap((tool) => tool.routes.map((route) => route.name));
  expect(reached.toSorted()).toEqual(ROUTES.map((route) => route.name).toSorted());
  const undescribed: string[] = [];
  const walk = (path: string, schema: Record<string, any>) => {
    for (const [key, property] of Object.entries<Record<string, any>>(schema.properties ?? {})) {
      if (!property.description) undescribed.push(`${path}.${key}`);
      walk(`${path}.${key}`, property);
      if (property.items) walk(`${path}.${key}[]`, property.items);
    }
  };
  for (const tool of MCP_TOOLS) {
    expect(tool.description.length).toBeGreaterThan(20);
    expect(JSON.stringify(tool.inputSchema).length).toBeLessThan(8000);
    walk(tool.name, tool.inputSchema);
  }
  expect(undescribed).toEqual([]);
});

test("a tool sends the call to the route its entity names, and to the editing route when id is given", () => {
  const tool = (name: string) => MCP_TOOLS.find((entry) => entry.name === name)!;
  const routeOf = (name: string, args: Record<string, unknown>) => {
    const picked = tool(name).pick(args);
    return typeof picked === "string" ? picked : picked.name;
  };
  expect(routeOf("save_activity", { entity: "transaction" })).toBe("create_transaction");
  expect(routeOf("save_activity", { entity: "transaction", id: "c123" })).toBe("update_transaction");
  expect(routeOf("save_pension", { entity: "unit_price" })).toBe("add_pension_unit_prices");
  expect(routeOf("save_pension", { entity: "unit_price", id: "c123" })).toBe("update_pension_unit_price");
  expect(routeOf("save_activity", { entity: "account" })).toBe("entity must be one of: transaction, category, recurring");
  expect(routeOf("find_transactions", {})).toBe("list_transactions");
  expect(routeOf("find_transactions", { id: "c123" })).toBe("get_transaction");
  expect(routeOf("summarize_transactions", {})).toBe("summarize_transactions");
  expect(routeOf("summarize_transactions", { by: "tag" })).toBe("list_transaction_tags");
  expect(routeOf("mark_notifications_read", {})).toContain("all: true");
  expect(routeOf("mark_notifications_read", { all: true })).toBe("mark_all_notifications_read");
  // What a field means and when it is required is part of the schema a model reads.
  const data = (tool("save_wealth").inputSchema.properties as any).data;
  expect(data.additionalProperties).toBe(false);
  expect(data.properties.type.description).toContain("BROKER");
  expect(data.properties.amount.description).toContain("Only for debt. Required for a new debt.");
  expect(data.properties.price.description).toContain("Also required when editing investment_transaction.");
  expect((tool("save_wealth").inputSchema.properties as any).entity.description).toContain("Editing one replaces it whole");
  expect(data.properties.category.default).toBeUndefined();
  expect(tool("delete_wealth").inputSchema.required).toEqual(["entity", "id"]);
  expect(tool("import_wealth_csv").inputSchema.required).toEqual(["kind", "csv"]);
});

test("parseCsv reads comma, semicolon and tab tables with quoted cells and keeps line numbers", () => {
  const comma = parseCsv('\uFEFFDate,Note,Amount\n2026-01-31,"lunch, with ""Ada""",12.5\n\n2026-02-01,,3\n');
  expect(comma.header).toEqual(["date", "note", "amount"]);
  expect(comma.rows.map((row) => [row.line, row.cell("date"), row.cell("note"), row.cell("amount"), row.cell("missing")])).toEqual([
    [2, "2026-01-31", 'lunch, with "Ada"', "12.5", ""],
    [4, "2026-02-01", "", "3", ""],
  ]);
  expect(parseCsv("date;amount\r\n2026-01-31;12,5").rows[0].cell("amount")).toBe("12,5");
  expect(parseCsv("date\tamount\n2026-01-31\t7").rows[0].cell("amount")).toBe("7");
  // The separator is read outside quotes: an account called "Joint; savings" keeps a comma table a comma table.
  expect(parseCsv('date,"Joint; savings"\n2026-01-31,7').header).toEqual(["date", "joint; savings"]);
});
