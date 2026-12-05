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
import { MCP_TOOLS, allows, inputSchema, pathParams, type McpTool } from "./tools.ts";

const INSTRUCTIONS =
  "Ledgerly is the user's personal finance ledger. Amounts are in the account or base currency (get_settings); " +
  "dates are ISO (YYYY-MM-DD). Look ids up with the list_* tools before creating or editing. " +
  "Only the tools this token's scopes allow are listed.";

/** Runs one tool as an in-process call to the API route it points at. */
async function callTool(
  tool: McpTool,
  args: Record<string, unknown>,
  principal: { user: AuthUser; scopes: string[] },
): Promise<CallToolResult> {
  const rest = { ...args };
  let path = tool.path;
  for (const name of pathParams(tool.path)) {
    path = path.replace(`:${name}`, encodeURIComponent(String(rest[name])));
    delete rest[name];
  }
  const url = new URL(`http://ledgerly.internal/api${path}`);
  let body: string | undefined;
  if (tool.body) body = JSON.stringify(rest.data ?? {});
  else
    for (const [key, value] of Object.entries(rest)) {
      if (value === undefined || value === null) continue;
      url.searchParams.set(key, value instanceof Date ? value.toISOString() : String(value));
    }

  const request = new Request(url.toString(), {
    method: tool.method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body,
  });
  internalPrincipals.set(request, principal.user);
  // Imported lazily: app.ts mounts the MCP route, which loads this module.
  const { app } = await import("../app.ts");
  const response = await app.fetch(request);
  const text = await response.text();
  if (!response.ok) return { isError: true, content: [{ type: "text", text: `HTTP ${response.status}: ${text}` }] };
  if (tool.project && text) {
    return { content: [{ type: "text", text: JSON.stringify(tool.project(JSON.parse(text), principal.scopes)) }] };
  }
  return { content: [{ type: "text", text: text || "OK" }] };
}

/** JSON Schema of a tool's arguments; dates (coerced by the routes) travel as ISO strings. */
function jsonSchema(tool: McpTool) {
  return z.toJSONSchema(inputSchema(tool), {
    io: "input",
    unrepresentable: "any",
    override: (ctx) => {
      if (ctx.zodSchema._zod.def.type === "date") Object.assign(ctx.jsonSchema, { type: "string", format: "date" });
    },
  }) as { type: "object"; [key: string]: unknown };
}

const toolError = (text: string): CallToolResult => ({ isError: true, content: [{ type: "text", text }] });

/** Answers one MCP HTTP request (stateless: a fresh server per request) with the tools the scopes allow. */
export async function handleMcpRequest(request: Request, principal: { user: AuthUser; scopes: string[] }) {
  const tools = MCP_TOOLS.filter((tool) => allows(principal.scopes, tool));
  const server = new Server(
    { name: "ledgerly", version: "1.0.0" },
    { capabilities: { tools: {} }, instructions: INSTRUCTIONS },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: jsonSchema(tool),
      annotations: {
        readOnlyHint: tool.level === "read",
        // Edits overwrite what was there; creations only add.
        destructiveHint: tool.level === "delete" || tool.method === "PUT" || tool.method === "PATCH",
        openWorldHint: tool.name === "search_assets", // asks the market data provider
      },
    })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    // A tool outside the token's scopes is unknown to it: checked here, not only hidden from the list.
    const tool = tools.find((t) => t.name === params.name);
    if (!tool) throw new McpError(ErrorCode.InvalidParams, `Unknown tool, or not allowed by this token's scopes: ${params.name}`);
    const args = inputSchema(tool).safeParse(params.arguments ?? {});
    if (!args.success) return toolError(z.prettifyError(args.error));
    return callTool(tool, args.data, principal);
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
