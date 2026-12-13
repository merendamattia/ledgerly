import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { api, unwrap } from "@/lib/api-client";
import { invalidateLedgerQueries, queryKeys } from "@/lib/query-keys";

export type Settings = InferResponseType<typeof api.settings.$get, 200>;
export type Release = InferResponseType<typeof api.settings.release.$get, 200>;
type UpdateSettingsInput = InferRequestType<typeof api.settings.$put>["json"];
type AcknowledgeReleaseInput = InferRequestType<
  (typeof api.settings)["release-acknowledgement"]["$post"]
>["json"];

/**
 * Loads application settings such as the base currency.
 */
export function useSettings(enabled = true) {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => unwrap<Settings>(await api.settings.$get()),
    enabled,
  });
}

/**
 * Updates application settings and refreshes settings-dependent dashboard data.
 */
export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (json: UpdateSettingsInput) =>
      unwrap<Settings>(await api.settings.$put({ json })),
    onSuccess: (settings) => {
      qc.setQueryData(queryKeys.settings, settings);
      invalidateLedgerQueries(qc, [queryKeys.dashboard]);
    },
  });
}

/**
 * Loads the notes of the release the backend runs. Refetched on every mount (sign-in, reload) and
 * on window focus once stale, so a returning tab picks up a deploy within minutes.
 */
export function useCurrentRelease() {
  return useQuery({
    queryKey: queryKeys.release,
    queryFn: async () => unwrap<Release>(await api.settings.release.$get()),
    staleTime: 5 * 60_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
}

/** Records the deployed release as seen by the authenticated user. */
export function useAcknowledgeRelease() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (json: AcknowledgeReleaseInput) =>
      unwrap<Settings>(await api.settings["release-acknowledgement"].$post({ json })),
    onSuccess: (settings) => qc.setQueryData(queryKeys.settings, settings),
  });
}
