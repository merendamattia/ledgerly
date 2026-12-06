import { z } from "zod";
import { importInvestmentTxRowSchema, importRowSchema, pensionContributionSchema, pensionValuationSchema } from "../../schemas/index.ts";
import { parseSnapshotDay } from "../../services/snapshotImport.ts";

// CSV imports for the MCP tools: the model writes a small table, this file turns it into the body of
// the app's own import routes. It only decodes and checks the text (every line, before any call);
// what is a duplicate and how the rows are saved is decided by the services behind those routes.

/** Makes an in-process API call as the token's user; throws "HTTP <status>: <body>" when it fails. */
export type Api = (method: "GET" | "POST", path: string, body?: unknown) => Promise<any>;
type CsvRow = { line: number; cells: number; cell: (name: string) => string };

const MAX_ROWS = 5000;
const MAX_PENSION_ROWS = 600;
/** Balance tables are wide: rows × account columns. */
const MAX_BALANCE_CELLS = 20_000;

/** Splits CSV text (comma, semicolon or tab, picked from the header; "quoted" cells may hold any of them). */
export function parseCsv(text: string): { header: string[]; rows: CsvRow[] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const first = lines.find((line) => line.trim()) ?? "";
  const bare = first.replace(/"[^"]*"/g, ""); // a separator inside a quoted name doesn't count
  const delimiter = bare.includes("\t") ? "\t" : bare.includes(";") ? ";" : ",";
  const records: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let closed = false; // just past a closing quote: only the separator may follow
  let start = 1;
  lines.forEach((line, index) => {
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (quoted) {
        if (char === '"' && line[i + 1] === '"') (cell += '"'), i++;
        else if (char === '"') (quoted = false), (closed = true);
        else cell += char;
      } else if (char === delimiter) cells.push(closed ? cell : cell.trim()), (cell = ""), (closed = false);
      else if (closed) {
        // '"1"2' must not become 12.
        if (char.trim()) throw new Error(`line ${start}: text after a closing quote; write a quote inside a quoted cell as ""`);
      } else if (char === '"' && !cell.trim()) (quoted = true), (cell = "");
      else cell += char;
    }
    if (quoted) return void (cell += "\n"); // a quoted cell spanning lines
    cells.push(closed ? cell : cell.trim());
    if (cells.some((value) => value.trim())) records.push({ line: start, cells });
    cells = [];
    cell = "";
    closed = false;
    start = index + 2;
  });
  if (quoted) throw new Error(`The quoted cell opened on line ${start} is never closed`);
  const [head, ...body] = records;
  // Trailing empty cells don't count, in the header or in a row: "a,b,," under "a,b" is fine.
  const filled = (values: string[]) => values.findLastIndex((value) => value.trim()) + 1;
  const header = (head?.cells ?? []).slice(0, filled(head?.cells ?? [])).map((name) => name.trim().toLowerCase());
  const at = new Map(header.map((name, index) => [name, index] as const).reverse()); // first of a repeated name
  return {
    header,
    rows: body.map(({ line, cells: values }) => ({
      line,
      cells: filled(values),
      cell: (name) => values[at.get(name) ?? -1]?.trim() ?? "",
    })),
  };
}

/**
 * "1234.56" (or "1234,56" when there is no dot); "" is undefined. Refused: anything that is not a plain
 * number ("1.234,56", "1 234"), a trillion or more, and more decimals than the column stores, which
 * the database would round into a value that no longer matches the table when it is sent again.
 * ponytail: "1,234" is read as 1.234, never as a thousand: a quantity of 0,125 looks the same.
 */
function decimal(raw: string, places: number): number | undefined {
  if (!raw) return undefined;
  const text = raw.includes(".") ? raw : raw.replace(",", ".");
  const value = Number(text);
  if (!/^-?\d+(\.\d+)?$/.test(text) || !Number.isFinite(value)) throw new Error(`"${raw}" is not a number like 1234.56`);
  if (Math.abs(value) >= 1e12) throw new Error(`"${raw}" is too large`);
  if ((text.split(".")[1]?.length ?? 0) > places) throw new Error(`"${raw}" has more than ${places} decimals`);
  // Past 15 digits a float no longer holds the number written.
  if (text.replace(/[-.]/g, "").replace(/^0+/, "").length > 15) throw new Error(`"${raw}" has more than 15 digits`);
  return value;
}
// Decimal places each kind of column stores (prisma/schema.prisma).
const money = (raw: string) => decimal(raw, 2);
const quantity = (raw: string) => decimal(raw, 10);
const assetPrice = (raw: string) => decimal(raw, 8);
const unitPrice = (raw: string) => decimal(raw, 6);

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
 * Reads every line with `read`. A header that misses a required column or names one the import does
 * not have (a typo would otherwise drop that column's values), or any bad line, fails the whole
 * import before anything is written, with up to 20 "line N: why" messages.
 */
function readAll<T>(csv: string, required: string[], optional: string[], read: (row: CsvRow) => T, max = MAX_ROWS): T[] {
  const { header, rows } = parseCsv(csv);
  // Sets, and at most ten names in a message: a header can be as wide as the request allows.
  const allowed = new Set([...required, ...optional]);
  const named = new Set<string>();
  const twice = new Set<string>();
  const unknown = new Set<string>();
  for (const name of header) {
    if (!allowed.has(name)) unknown.add(name || "(no name)");
    else (named.has(name) ? twice : named).add(name);
  }
  const some = (names: Iterable<string>) => [...names].slice(0, 10).join(", ");
  const missing = required.filter((name) => !named.has(name));
  if (missing.length) throw new Error(`The header row must name the columns ${required.join(", ")}; missing: ${missing.join(", ")}`);
  if (unknown.size) {
    throw new Error(`The header row has columns this import does not take: ${some(unknown)}. Its columns are: ${some(allowed)}`);
  }
  if (twice.size) throw new Error(`The header row names a column twice: ${some(twice)}`);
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

/** Checks a row against the route's own schema (for the "line N" message) and keeps the day as text. */
const checked = <T extends { date: string }>(schema: z.ZodType, row: T): T => (schema.parse(row), row);

export const importTransactions = (args: { csv: string }, api: Api) => {
  const rows = readAll(args.csv, ["date", "amount", "direction"], ["category", "note"], (row) =>
    checked(importRowSchema, {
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
  const rows = readAll(args.csv, ["date", "side", "asset", "account", "quantity", "price"], ["fee", "note"], (row) =>
    checked(importInvestmentTxRowSchema, {
      date: day(row.cell("date")),
      side: upper(row.cell("side"), SIDES, "side"),
      tickerId: asset(row.cell("asset")),
      cashAccountId: account(row.cell("account")),
      quantity: quantity(row.cell("quantity")),
      price: assetPrice(row.cell("price")),
      fee: money(row.cell("fee")),
      note: row.cell("note") || null,
    }),
  );
  return api("POST", "/investment-transactions/import/commit", { rows });
}

export async function importBalanceSnapshots(args: { csv: string }, api: Api) {
  const [accounts, debts] = await Promise.all([api("GET", "/accounts"), api("GET", "/debts")]);
  const targets = [
    ...accounts.map((a: { id: string; name: string }) => ({ ...a, kind: "CASH" as const })),
    ...debts.map((d: { id: string; name: string }) => ({ ...d, kind: "DEBT" as const })),
  ];
  const { header, rows: lines } = parseCsv(args.csv);
  if (header[0] !== "date" || header.length < 2) {
    throw new Error("The header row must be date, then one column per account or debt (its name or id)");
  }
  const names = header.slice(1);
  if (lines.length * names.length > MAX_BALANCE_CELLS) {
    throw new Error(`At most ${MAX_BALANCE_CELLS} cells per import (${lines.length} rows × ${names.length} columns); split the file`);
  }
  const find = lookup(targets, "account or debt", "create it first with save_wealth");
  // Header names are lowercased by parseCsv; the column order is what the commit maps.
  const columns = names.map((name, i) => {
    const id = find(name);
    return { action: "existing" as const, index: i + 1, kind: targets.find((target) => target.id === id)!.kind, id };
  });
  if (new Set(columns.map((column) => column.id)).size < columns.length) {
    throw new Error("Two columns are the same account or debt (its name and its id?)");
  }
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const rows = readAll(args.csv, ["date"], names, (row) => {
    const date = day(row.cell("date"));
    // The latest snapshot becomes the current balance: a future day would hide today's.
    if (date > tomorrow) throw new Error(`"${row.cell("date")}" is in the future`);
    return [
      date,
      ...columns.map((column, i) => {
        const value = money(row.cell(names[i]));
        if (column.kind === "DEBT" && value !== undefined && value < 0) {
          throw new Error(`"${row.cell(names[i])}": a debt is the amount owed, written without a minus sign`);
        }
        // Two decimals: the commit reads "1234.567" as thousands.
        return value?.toFixed(2) ?? "";
      }),
    ];
  });
  return api("POST", "/snapshots/import/commit", { dateColumn: 0, columns, rows });
}

export async function importPensionContributions(args: { fundId: string; csv: string }, api: Api) {
  const rows = readAll(
    args.csv,
    ["date"],
    ["tfr", "employee", "employer", "note"],
    (row) =>
      checked(pensionContributionSchema, {
        date: day(row.cell("date")),
        tfr: money(row.cell("tfr")),
        employee: money(row.cell("employee")),
        employer: money(row.cell("employer")),
        note: row.cell("note") || null,
      }),
    MAX_PENSION_ROWS,
  );
  return api("POST", `/pension/funds/${args.fundId}/contributions/import`, { rows });
}

export async function importPensionValuations(args: { fundId: string; csv: string }, api: Api) {
  const rows = readAll(
    args.csv,
    ["date", "value"],
    ["units", "note"],
    (row) =>
      checked(pensionValuationSchema, {
        date: day(row.cell("date")),
        value: money(row.cell("value")),
        units: quantity(row.cell("units")) ?? null,
        note: row.cell("note") || null,
      }),
    MAX_PENSION_ROWS,
  );
  return api("POST", `/pension/funds/${args.fundId}/valuations/import`, { rows });
}

export function importPensionUnitPrices(args: { fundId: string; csv: string }, api: Api) {
  const prices = readAll(
    args.csv,
    ["date", "price"],
    [],
    (row) => ({ date: day(row.cell("date")), price: z.number().positive().parse(unitPrice(row.cell("price"))) }),
    MAX_PENSION_ROWS,
  );
  return api("POST", `/pension/funds/${args.fundId}/prices`, { prices });
}
