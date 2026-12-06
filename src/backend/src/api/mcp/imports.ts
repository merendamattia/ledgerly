import { z } from "zod";
import { importRowSchema, pensionContributionSchema, pensionValuationSchema } from "../../schemas/index.ts";
import { parseSnapshotDay } from "../../services/snapshotImport.ts";

// CSV imports for the MCP tools: the model writes a small table, the MCP layer checks every line
// and only then hands the rows to the same routes the web app's imports and forms use.
// ponytail: no new endpoints; pension contributions and valuations go one POST per row (≤ 600), not in
// one transaction: every row is checked against the routes' schemas and the columns' sizes first, so what
// can still stop halfway is the database itself. A bulk route with a transaction is the upgrade.

/** Makes an in-process API call as the token's user; throws "HTTP <status>: <body>" when it fails. */
export type Api = (method: "GET" | "POST", path: string, body?: unknown) => Promise<any>;
type Row = { line: number; cells: number; cell: (name: string) => string };

const MAX_ROWS = 5000;
const MAX_PENSION_ROWS = 600;
/** Balance tables are wide: rows × account columns. */
const MAX_BALANCE_CELLS = 20_000;

/** Splits CSV text (comma, semicolon or tab, picked from the header; "quoted" cells may hold any of them). */
export function parseCsv(text: string): { header: string[]; rows: Row[] } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const first = lines.find((line) => line.trim()) ?? "";
  const bare = first.replace(/"[^"]*"/g, ""); // a separator inside a quoted name doesn't count
  const delimiter = bare.includes("\t") ? "\t" : bare.includes(";") ? ";" : ",";
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let start = 1;
  lines.forEach((line, index) => {
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (quoted) {
        if (char === '"' && line[i + 1] === '"') (cell += '"'), i++;
        else if (char === '"') quoted = false;
        else cell += char;
      } else if (char === '"' && !cell.trim()) quoted = true;
      else if (char === delimiter) cells.push(cell.trim()), (cell = "");
      else cell += char;
    }
    if (quoted) return void (cell += "\n"); // a quoted cell spanning lines
    cells.push(cell.trim());
    if (cells.some(Boolean)) records.push({ line: start, cells });
    cells = [];
    cell = "";
    start = index + 2;
  });
  if (quoted) throw new Error(`The quoted cell opened on line ${start} is never closed`);
  const [head, ...body] = records;
  const header = (head?.cells ?? []).map((name) => name.toLowerCase());
  return {
    header,
    rows: body.map(({ line, cells: values }) => ({
      line,
      // Trailing empty cells don't count: "a,b,," under a two-column header is fine.
      cells: values.findLastIndex(Boolean) + 1,
      cell: (name) => values[header.indexOf(name)] ?? "",
    })),
  };
}

/**
 * "1234.56" (or "1234,56" when there is no dot); "" is undefined. Thousands separators are refused, and
 * so is anything the columns could not hold: a trillion or more, or (money) more than two decimals,
 * which the database would round into a value that no longer matches the table when it is sent again.
 */
function number(raw: string, money = false): number | undefined {
  if (!raw) return undefined;
  const text = raw.includes(".") ? raw : raw.replace(",", ".");
  const value = Number(text);
  if (!/^-?\d+(\.\d+)?$/.test(text) || !Number.isFinite(value)) throw new Error(`"${raw}" is not a number like 1234.56`);
  if (Math.abs(value) >= 1e12) throw new Error(`"${raw}" is too large`);
  if (money && !/^-?\d+(\.\d{1,2})?$/.test(text)) throw new Error(`"${raw}" has more than two decimals`);
  return value;
}
const money = (raw: string) => number(raw, true);

/** YYYY-MM-DD (or DD/MM/YYYY) as YYYY-MM-DD; a bare year or month is not a day. */
function day(raw: string): string {
  const date = /^\d{4}-\d{1,2}-\d{1,2}$|^\d{1,2}\/\d{1,2}\/\d{4}$/.test(raw) ? parseSnapshotDay(raw) : null;
  if (!date) throw new Error(`"${raw}" is not a date like 2026-01-31`);
  return date.toISOString().slice(0, 10);
}

function upper(raw: string, allowed: readonly string[], column: string): string | undefined {
  if (!raw) return undefined;
  const value = raw.toUpperCase();
  if (!allowed.includes(value)) throw new Error(`${column} must be ${allowed.join(" or ")}, not "${raw}"`);
  return value;
}

/**
 * Reads every line with `read`; any bad line fails the whole import before anything is written,
 * with up to 20 "line N: why" messages.
 */
function readAll<T>(csv: string, required: string[], read: (row: Row) => T, max = MAX_ROWS): T[] {
  const { header, rows } = parseCsv(csv);
  const missing = required.filter((name) => !header.includes(name));
  if (missing.length) throw new Error(`The header row must name the columns ${required.join(", ")}; missing: ${missing.join(", ")}`);
  const twice = header.filter((name, index) => name && header.indexOf(name) !== index);
  if (twice.length) throw new Error(`The header row names a column twice: ${[...new Set(twice)].join(", ")}`);
  if (!rows.length) throw new Error("No rows under the header");
  if (rows.length > max) throw new Error(`At most ${max} rows per import (got ${rows.length}); split the file`);
  const errors: string[] = [];
  const out: T[] = [];
  for (const row of rows) {
    try {
      if (row.cells > header.length) {
        throw new Error(`${row.cells} cells under ${header.length} columns; put a cell that contains the separator in "double quotes"`);
      }
      out.push(read(row));
    } catch (error) {
      errors.push(`line ${row.line}: ${error instanceof z.ZodError ? z.prettifyError(error).replaceAll("\n", " ") : (error as Error).message}`);
    }
  }
  if (errors.length) {
    throw new Error(`Nothing imported, ${errors.length} line(s) to fix:\n${errors.slice(0, 20).join("\n")}`);
  }
  return out;
}

/** Name (any case) or id → id, from a list the user owns. */
function lookup(items: { id: string; name?: string; symbol?: string }[], what: string, hint: string) {
  return (raw: string) => {
    const key = raw.trim().toLowerCase();
    const hits = items.filter((item) => item.id === raw.trim() || (item.symbol ?? item.name)?.toLowerCase() === key);
    if (hits.length === 1) return hits[0].id;
    throw new Error(hits.length ? `${what} "${raw}" is ambiguous, use its id` : `no ${what} "${raw}"; ${hint}`);
  };
}

const DIRECTIONS = ["INCOME", "EXPENSE"] as const;
const SIDES = ["BUY", "SELL"] as const;

export const importTransactions = (args: { csv: string }, api: Api) => {
  const rows = readAll(args.csv, ["date", "amount", "direction"], (row) =>
    importRowSchema.parse({
      date: day(row.cell("date")),
      amount: money(row.cell("amount")),
      direction: upper(row.cell("direction"), DIRECTIONS, "direction"),
      category: row.cell("category") || null,
      note: row.cell("note") || null,
    }),
  );
  return api("POST", "/expenses/import/commit", { rows });
};

export async function importInvestmentTransactions(args: { csv: string }, api: Api) {
  const [tickers, accounts] = await Promise.all([api("GET", "/tickers"), api("GET", "/accounts")]);
  const asset = lookup(tickers, "asset", "add it first with save_asset");
  const account = lookup(accounts, "account", "create it first with save_wealth (entity account, type BROKER)");
  const rows = readAll(args.csv, ["date", "side", "asset", "account", "quantity", "price"], (row) => ({
    date: day(row.cell("date")),
    side: upper(row.cell("side"), SIDES, "side"),
    tickerId: asset(row.cell("asset")),
    cashAccountId: account(row.cell("account")),
    quantity: number(row.cell("quantity")),
    price: number(row.cell("price")),
    fee: number(row.cell("fee")),
    note: row.cell("note") || null,
  }));
  return api("POST", "/investment-transactions/import/commit", { rows });
}

export async function importBalanceSnapshots(args: { csv: string }, api: Api) {
  const [accounts, debts] = await Promise.all([api("GET", "/accounts"), api("GET", "/debts")]);
  const targets = [
    ...accounts.map((a: { id: string; name: string }) => ({ ...a, kind: "CASH" as const })),
    ...debts.map((d: { id: string; name: string }) => ({ ...d, kind: "DEBT" as const })),
  ];
  const { header } = parseCsv(args.csv);
  if (header[0] !== "date" || header.length < 2) {
    throw new Error("The header row must be date, then one column per account or debt (its name or id)");
  }
  const find = lookup(targets, "account or debt", "create it first with save_wealth");
  const columns = header.slice(1).map((name, i) => {
    const id = find(name);
    return { action: "existing" as const, index: i + 1, kind: targets.find((target) => target.id === id)!.kind, id };
  });
  if (new Set(columns.map((column) => column.id)).size < columns.length) {
    throw new Error("Two columns are the same account or debt (its name and its id?)");
  }
  // Header names are lowercased by parseCsv; the column order is what the commit maps.
  const rows = readAll(args.csv, ["date"], (row) => [
    day(row.cell("date")),
    // Two decimals: the commit reads "1234.567" as thousands.
    ...header.slice(1).map((name) => money(row.cell(name))?.toFixed(2) ?? ""),
  ]);
  if (rows.length * columns.length > MAX_BALANCE_CELLS) {
    throw new Error(`At most ${MAX_BALANCE_CELLS} cells per import (${rows.length} rows × ${columns.length} columns); split the file`);
  }
  return api("POST", "/snapshots/import/commit", { dateColumn: 0, columns, rows });
}

export async function importPensionContributions(args: { fundId: string; csv: string }, api: Api) {
  const rows = readAll(
    args.csv,
    ["date"],
    (row) => ({
      ...pensionContributionSchema.parse({
        date: day(row.cell("date")),
        tfr: money(row.cell("tfr")),
        employee: money(row.cell("employee")),
        employer: money(row.cell("employer")),
        note: row.cell("note") || null,
      }),
      date: day(row.cell("date")),
    }),
    MAX_PENSION_ROWS,
  );
  // Contributions have no natural key in the database: skip a row equal (note included) to one already
  // recorded. ponytail: read then write, so two identical imports at the same instant can both insert.
  const fund = (await api("GET", "/pension")).find((f: { id: string }) => f.id === args.fundId);
  if (!fund) throw new Error(`No pension fund ${args.fundId}; see list_wealth entity=pension_funds`);
  const key = (c: { date: string; tfr: number; employee: number; employer: number; note?: string | null }) =>
    [c.date.slice(0, 10), Number(c.tfr).toFixed(2), Number(c.employee).toFixed(2), Number(c.employer).toFixed(2), c.note ?? ""].join("|");
  const seen = new Set<string>(fund.contributions.map(key));
  let imported = 0;
  for (const row of rows) {
    if (seen.has(key(row))) continue;
    seen.add(key(row));
    await api("POST", `/pension/funds/${args.fundId}/contributions`, row);
    imported++;
  }
  return { imported, skipped: rows.length - imported };
}

export async function importPensionValuations(args: { fundId: string; csv: string }, api: Api) {
  const rows = readAll(
    args.csv,
    ["date", "value"],
    (row) => ({
      ...pensionValuationSchema.parse({
        date: day(row.cell("date")),
        value: money(row.cell("value")),
        units: number(row.cell("units")) ?? null,
        note: row.cell("note") || null,
      }),
      date: day(row.cell("date")),
    }),
    MAX_PENSION_ROWS,
  );
  // The route keeps one valuation per date: a date already there is replaced.
  for (const row of rows) await api("POST", `/pension/funds/${args.fundId}/valuations`, row);
  return { imported: rows.length };
}

export function importPensionUnitPrices(args: { fundId: string; csv: string }, api: Api) {
  const prices = readAll(
    args.csv,
    ["date", "price"],
    (row) => ({ date: day(row.cell("date")), price: z.number().positive().parse(number(row.cell("price"))) }),
    MAX_PENSION_ROWS,
  );
  return api("POST", `/pension/funds/${args.fundId}/prices`, { prices });
}
