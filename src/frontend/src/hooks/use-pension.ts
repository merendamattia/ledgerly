import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { api, unwrap } from "@/lib/api-client";
import { invalidateLedgerQueries, queryKeys } from "@/lib/query-keys";

export type PensionFund = InferResponseType<typeof api.pension.$get, 200>[number];
export type PensionValuation = PensionFund["valuations"][number];
export type PensionContribution = PensionFund["contributions"][number];
export type PensionFundInput = InferRequestType<typeof api.pension.funds.$post>["json"];
export type PensionValuationInput = InferRequestType<
  (typeof api.pension.funds)[":id"]["valuations"]["$post"]
>["json"];
export type PensionContributionInput = InferRequestType<
  (typeof api.pension.funds)[":id"]["contributions"]["$post"]
>["json"];

/** Loads every pension fund with its valuations, contributions, summary and series. */
export function usePension() {
  return useQuery({
    queryKey: queryKeys.pension,
    queryFn: async () => unwrap<PensionFund[]>(await api.pension.$get()),
  });
}

/** Wraps a pension mutation so it refreshes the pension view and net worth. */
function usePensionMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => invalidateLedgerQueries(qc, [queryKeys.pension, queryKeys.dashboard]),
  });
}

export function useSavePensionFund() {
  return usePensionMutation(async ({ id, ...json }: PensionFundInput & { id?: string }) =>
    id
      ? unwrap<{ ok: true }>(await api.pension.funds[":id"].$put({ param: { id }, json }))
      : unwrap<{ id: string }>(await api.pension.funds.$post({ json })),
  );
}

export function useDeletePensionFund() {
  return usePensionMutation(async (id: string) =>
    unwrap<{ ok: true }>(await api.pension.funds[":id"].$delete({ param: { id } })),
  );
}

export function useSavePensionValuation() {
  return usePensionMutation(
    async ({ fundId, id, ...json }: PensionValuationInput & { fundId: string; id?: string }) =>
      id
        ? unwrap<{ ok: true }>(await api.pension.valuations[":id"].$put({ param: { id }, json }))
        : unwrap<{ id: string }>(
            await api.pension.funds[":id"].valuations.$post({ param: { id: fundId }, json }),
          ),
  );
}

export function useDeletePensionValuation() {
  return usePensionMutation(async (id: string) =>
    unwrap<{ ok: true }>(await api.pension.valuations[":id"].$delete({ param: { id } })),
  );
}

export function useSavePensionContribution() {
  return usePensionMutation(
    async ({ fundId, id, ...json }: PensionContributionInput & { fundId: string; id?: string }) =>
      id
        ? unwrap<{ ok: true }>(await api.pension.contributions[":id"].$put({ param: { id }, json }))
        : unwrap<{ id: string }>(
            await api.pension.funds[":id"].contributions.$post({ param: { id: fundId }, json }),
          ),
  );
}

export function useDeletePensionContribution() {
  return usePensionMutation(async (id: string) =>
    unwrap<{ ok: true }>(await api.pension.contributions[":id"].$delete({ param: { id } })),
  );
}
