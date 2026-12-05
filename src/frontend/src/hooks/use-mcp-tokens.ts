import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { api, unwrap } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { keepWhileLimitGrows } from "@/hooks/use-expenses";
import { invalidateLedgerQueries, queryKeys } from "@/lib/query-keys";

export type McpTokenList = InferResponseType<typeof api.mcp.tokens.$get, 200>;
export type McpToken = McpTokenList["tokens"][number];
export type CreateMcpTokenInput = InferRequestType<typeof api.mcp.tokens.$post>["json"];
type CreatedMcpToken = InferResponseType<typeof api.mcp.tokens.$post, 201>;

/** The user's MCP tokens (metadata only; secrets are never listed). */
export function useMcpTokens() {
  return useQuery({
    queryKey: queryKeys.mcpTokens,
    queryFn: async () => unwrap<McpTokenList>(await api.mcp.tokens.$get()),
  });
}

/** Creates a token; the response carries the secret, shown once. */
export function useCreateMcpToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (json: CreateMcpTokenInput) => unwrap<CreatedMcpToken>(await api.mcp.tokens.$post({ json })),
    onSuccess: () => invalidateLedgerQueries(qc, [queryKeys.mcpTokens]),
  });
}

/** New secret with a fresh expiry of the same length; the old secret stops working. */
export function useRotateMcpToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap<CreatedMcpToken>(await api.mcp.tokens[":id"].rotate.$post({ param: { id } })),
    onSuccess: () => invalidateLedgerQueries(qc, [queryKeys.mcpTokens]),
  });
}

/** Revokes a token immediately. */
export function useRevokeMcpToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap<{ ok: boolean }>(await api.mcp.tokens[":id"].$delete({ param: { id } })),
    onSuccess: () => invalidateLedgerQueries(qc, [queryKeys.mcpTokens]),
  });
}

export type McpLogFilters = { tokenId?: string; outcome?: "ok" | "error" | "denied"; limit: number };
export type McpLogPage = InferResponseType<typeof api.mcp.logs.$get, 200>;
export type McpLogEntry = McpLogPage["items"][number];

/** The MCP audit trail, newest first; earlier rows stay on screen while "Load more" fetches. */
export function useMcpLogs(filters: McpLogFilters) {
  return useQuery({
    queryKey: [...queryKeys.mcpLogs, filters],
    queryFn: async () =>
      unwrap<McpLogPage>(
        await api.mcp.logs.$get({
          query: {
            ...(filters.tokenId ? { tokenId: filters.tokenId } : {}),
            ...(filters.outcome ? { outcome: filters.outcome } : {}),
            limit: String(filters.limit),
          },
        }),
      ),
    placeholderData: keepWhileLimitGrows<McpLogPage>(filters),
  });
}

export type OAuthAppList = InferResponseType<(typeof api.mcp)["oauth-apps"]["$get"], 200>;
export type OAuthApp = OAuthAppList["apps"][number];

/** Apps the user connected through OAuth (Claude, …), with the scopes each was granted. */
export function useOAuthApps() {
  return useQuery({
    queryKey: queryKeys.oauthApps,
    queryFn: async () => unwrap<OAuthAppList>(await api.mcp["oauth-apps"].$get()),
  });
}

/** Disconnects an app: its consent and every token it holds stop working at once. */
export function useRevokeOAuthApp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (clientId: string) =>
      unwrap<{ ok: boolean }>(await api.mcp["oauth-apps"][":clientId"].$delete({ param: { clientId } })),
    onSuccess: () => invalidateLedgerQueries(qc, [queryKeys.oauthApps, queryKeys.mcpLogs]),
  });
}

/** Public details (name, site) of the OAuth client asking for access, for the consent page. */
export function useOAuthClient(clientId: string | null) {
  return useQuery({
    queryKey: ["oauth-client", clientId],
    enabled: Boolean(clientId),
    queryFn: async () => {
      const { data, error } = await authClient.$fetch<{ client_id: string; client_name?: string; client_uri?: string }>(
        "/oauth2/public-client",
        { query: { client_id: clientId } },
      );
      if (error) throw new Error(error.message ?? "OAuth client not found");
      return data;
    },
  });
}
