import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { internalPrincipals } from "../internalPrincipals.ts";
import type { AuthUser } from "../types.ts";
import { MCP_TOOLS, type McpTool } from "./catalog.ts";
import { allows, compact, inputSchema, pathParams, type McpRoute } from "./tools.ts";

const INSTRUCTIONS =
  "Ledgerly is the user's personal finance ledger. Amounts are in the account or base currency (get_settings); " +
  "dates are ISO (YYYY-MM-DD). Look ids up with the list and find tools before creating or editing. " +
  "Only the tools this token's scopes allow are listed; most take an entity (or kind, action) argument that says " +
  "what they act on. Results omit empty (null) fields; long histories come one point per period (interval, from, to). " +
  "Prefer the aggregate tools (get_dashboard, summarize_transactions, cashflow_matrix, net_worth_history) over " +
  "paging through movements, and the CSV imports over many single writes.";

let apiApp: (typeof import("../app.ts"))["app"] | undefined;
type Principal = { user: AuthUser; scopes: string[] };

const toolError = (text: string): CallToolResult => ({ isError: true, content: [{ type: "text", text }] });
const toolResult = (data: unknown): CallToolResult => ({ content: [{ type: "text", text: JSON.stringify(compact(data)) }] });

/** An in-process call to an API route as the token's user. */
async function apiFetch(principal: Principal, method: string, url: URL, body?: unknown) {
  const request = new Request(url.toString(), {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  internalPrincipals.set(request, principal.user);
  // Imported lazily: app.ts mounts the MCP route, which loads this module.
  apiApp ??= (await import("../app.ts")).app;
  return apiApp.fetch(request);
}

/** Runs one route with validated arguments: a single API call, or the route's own `run` (CSV imports). */
async function callRoute(route: McpRoute, args: Record<string, unknown>, principal: Principal): Promise<CallToolResult> {
  if (route.run) {
    try {
      return toolResult(
        await route.run(args, async (method, path, body) => {
          const response = await apiFetch(principal, method, new URL(`http://ledgerly.internal/api${path}`), body);
          const text = await response.text();
          if (!response.ok) throw new Error(`HTTP ${response.status}: ${text}`);
          return text ? JSON.parse(text) : null;
        }),
      );
    } catch (error) {
      return toolError(error instanceof Error ? error.message : String(error));
    }
  }
  const rest = { ...args };
  for (const name of Object.keys(route.shape?.shape ?? {})) delete rest[name];
  let path = route.path;
  for (const name of pathParams(route.path)) {
    path = path.replace(`:${name}`, encodeURIComponent(String(rest[name])));
    delete rest[name];
  }
  const url = new URL(`http://ledgerly.internal/api${path}`);
  if (!route.body)
    for (const [key, value] of Object.entries(rest)) {
      if (value === undefined || value === null) continue;
      url.searchParams.set(key, value instanceof Date ? value.toISOString() : String(value));
    }
  const response = await apiFetch(principal, route.method, url, route.body ? (rest.data ?? {}) : undefined);
  const text = await response.text();
  if (!response.ok) return toolError(`HTTP ${response.status}: ${text}`);
  if (!text || !response.headers.get("content-type")?.includes("application/json")) {
    return { content: [{ type: "text", text: text || "OK" }] };
  }
  const data = JSON.parse(text);
  return toolResult(route.project ? route.project(data, principal.scopes, args) : data);
}

const isDate = (schema: unknown): boolean => {
  let inner = schema as { unwrap?: () => unknown };
  while (typeof inner?.unwrap === "function") inner = inner.unwrap() as typeof inner;
  return inner instanceof z.ZodDate;
};

/**
 * What the chosen route would drop or misread without saying so: an argument or a data field of
 * another branch (a filter the route ignores, a field it does not store), and a date that is not
 * a date string (the API coerces null or a number to 1970).
 */
function misuse(tool: McpTool, route: McpRoute, raw: Record<string, unknown>): string | null {
  const shape = VALIDATORS.get(route)!.shape as Record<string, unknown>;
  const own = TOOL_ONLY.get(tool)!;
  const unused = Object.keys(raw).filter((key) => !(key in shape) && !own.includes(key));
  if (unused.length) {
    return `${unused.join(", ")}: not used by this call. Its arguments are: ${[...own, ...Object.keys(shape)].join(", ")}.`;
  }
  const data = raw.data && typeof raw.data === "object" && !Array.isArray(raw.data) ? (raw.data as Record<string, unknown>) : {};
  const fields = route.body instanceof z.ZodObject ? (route.body.shape as Record<string, unknown>) : null;
  if (fields) {
    const stray = Object.keys(data).filter((key) => !(key in fields));
    if (stray.length) return `data has fields this record does not take: ${stray.join(", ")}. Its fields are: ${Object.keys(fields).join(", ")}.`;
  }
  for (const [where, schemas, values] of [["", shape, raw], ["data.", fields ?? {}, data]] as const) {
    for (const [key, value] of Object.entries(values)) {
      if (isDate(schemas[key]) && !(typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value))) {
        return `${where}${key} must be a date like 2026-01-31`;
      }
    }
  }
  return null;
}

// Built once: the tools/list entry of every tool, and the argument validator of every route.
const COMPILED = new Map(
  MCP_TOOLS.map((tool) => [
    tool.name,
    {
      tool,
      listing: {
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: {
          readOnlyHint: tool.level === "read",
          // Edits and deletes overwrite what was there; creations only add.
          destructiveHint: tool.level === "delete" || tool.routes.some((route) => route.method === "PUT" || route.method === "PATCH" || route.run),
          openWorldHint: tool.name === "search_assets", // asks the market data provider
        },
      },
    },
  ]),
);
const VALIDATORS = new Map(MCP_TOOLS.flatMap((tool) => tool.routes).map((route) => [route, inputSchema(route)]));
// ponytail: a client that listed the tools before they were grouped still calls a route by its own
// name. It keeps answering, with the scopes of the tool that now holds it and the same checks, and is
// never listed. Delete this map once the connected clients have refreshed their list.
const BY_ROUTE_NAME = new Map(MCP_TOOLS.flatMap((tool) => tool.routes.map((route) => [route.name, { tool, route }] as const)));
// Arguments that belong to the tool itself (its selector, `all`), not to one of its routes.
const TOOL_ONLY = new Map(
  MCP_TOOLS.map((tool) => {
    const routed = new Set(tool.routes.flatMap((route) => Object.keys(VALIDATORS.get(route)!.shape)));
    return [tool, Object.keys(tool.inputSchema.properties as object).filter((key) => !routed.has(key))];
  }),
);

/** Answers one MCP HTTP request (stateless: a fresh server per request) with the tools the scopes allow. */
export async function handleMcpRequest(
  request: Request,
  principal: { user: AuthUser; scopes: string[] },
  /** The body the endpoint already read; the transport answers -32700 itself when it is undefined. */
  parsedBody: unknown,
) {
  const allowed = [...COMPILED.values()].filter(({ tool }) => allows(principal.scopes, tool));
  const server = new Server(
    { name: "ledgerly", version: "1.0.0" },
    { capabilities: { tools: {} }, instructions: INSTRUCTIONS },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: allowed.map((entry) => entry.listing) }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    // A tool outside the token's scopes is unknown to it: checked here, not only hidden from the list.
    const former = COMPILED.has(params.name) ? undefined : BY_ROUTE_NAME.get(params.name);
    const tool = COMPILED.get(params.name)?.tool ?? former?.tool;
    if (!tool || !allows(principal.scopes, tool)) {
      throw new McpError(ErrorCode.InvalidParams, `Unknown tool, or not allowed by this token's scopes: ${params.name}`);
    }
    // Some clients fill every optional argument with null: at the top level that is "not given".
    const raw = Object.fromEntries(Object.entries(params.arguments ?? {}).filter(([, value]) => value !== null));
    // The pension "add" tools used to take the fund as `id`.
    if (former && pathParams(former.route.path).includes("fundId") && raw.fundId === undefined) {
      raw.fundId = raw.id;
      delete raw.id;
    }
    const route = former?.route ?? tool.pick(raw);
    if (typeof route === "string") return toolError(route);
    const wrong = misuse(tool, route, raw);
    if (wrong) return toolError(wrong);
    const args = VALIDATORS.get(route)!.safeParse(raw);
    if (!args.success) return toolError(z.prettifyError(args.error));
    return callRoute(route, args.data, principal);
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request, { parsedBody });
}
