"use client";

import type { ReactNode } from "react";
import { useFilterLabels } from "@/components/use-filter-labels";
import {
  FilterChip,
  Filters,
  createFilterQuery,
  createFilterRule,
  type FilterField,
} from "@/components/reui/filters/filters";

export interface FilterChoiceOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

/**
 * A filter that always holds one value (chart period, All / Unread, Expenses /
 * Income), drawn as the same ReUI chip as the Activity filter bar:
 * `[icon Label] [is] [value]`. The value opens a searchable list once there are
 * enough options; the chip cannot be removed, negated or duplicated.
 */
export function FilterChoice<T extends string>({
  id,
  label,
  icon,
  value,
  options,
  onValueChange,
  className,
}: {
  id: string;
  label: string;
  icon?: ReactNode;
  value: T;
  options: readonly FilterChoiceOption<T>[];
  onValueChange: (value: T) => void;
  className?: string;
}) {
  const { labels, operatorLabels } = useFilterLabels();
  const field: FilterField = {
    id,
    label,
    icon,
    type: "select",
    searchable: options.length > 8,
    operators: [{ value: "is", label: operatorLabels.is }],
    options: options.map((option) => ({ value: option.value, label: option.label, icon: option.icon })),
  };
  const rule = createFilterRule({ id, path: [id], operator: "is", value });
  return (
    <Filters
      fields={[field]}
      query={createFilterQuery([rule])}
      onBeforeQueryChange={(_next, details) => details.reason === "update"}
      onQueryChange={(_next, details) => {
        const next = details.rule?.value as T | undefined;
        if (next && next !== value) onValueChange(next);
      }}
      labels={labels}
      operatorLabels={operatorLabels}
      size="sm"
    >
      <div className={className}>
        <FilterChip rule={rule} index={0} />
      </div>
    </Filters>
  );
}
