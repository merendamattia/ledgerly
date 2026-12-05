"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import type { FilterLabels } from "@/components/reui/filters/filters";
import type { FilterOperatorLabels } from "@/components/reui/filters/filters-operators";

/** Localized chrome and operator wording for every ReUI `Filters` bar. */
export function useFilterLabels(): { labels: Partial<FilterLabels>; operatorLabels: FilterOperatorLabels } {
  const t = useTranslations("filters");
  return useMemo(
    () => ({
      labels: {
        addFilter: t("addFilter"),
        addCondition: t("addFilter"),
        clearAll: t("clearAll"),
        searchFields: t("searchFields"),
        searchOperators: t("searchOptions"),
        searchOptions: t("searchOptions"),
        back: t("back"),
        clear: t("clear"),
        apply: t("apply"),
        discard: t("discard"),
        empty: t("empty"),
        loading: t("loading"),
        remove: t("remove"),
        filtersLabel: t("filtersLabel"),
        selectPlaceholder: t("selectPlaceholder"),
        selectCondition: t("selectCondition"),
        noValue: t("noValue"),
        valuePlaceholder: t("valuePlaceholder"),
        fieldsLabel: t("fieldsLabel"),
        actionsLabel: t("actionsLabel"),
        chipMenu: (field) => t("chipMenu", { field }),
        valueCount: (count) => t("valueCount", { count }),
        itemCount: (count) => t("itemCount", { count }),
        resultsAnnouncement: (count) => t("results", { count }),
        countAnnouncement: (count) => t("applied", { count }),
      },
      operatorLabels: { is: t("is"), is_any_of: t("isAnyOf"), contains: t("contains") },
    }),
    [t],
  );
}
