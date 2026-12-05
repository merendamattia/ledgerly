"use client";

import type { ReactNode } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
}

/**
 * Single-choice segmented control (period filters, chart modes, section switches)
 * on shadcn's ToggleGroup. Always keeps one option selected. `fill` stretches the
 * options to the container width (narrow cards, phones); long rows scroll inside
 * the control instead of widening the page.
 */
export function Segmented<T extends string>({
  value,
  onValueChange,
  options,
  label,
  fill = false,
  className,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  label: string;
  fill?: boolean;
  className?: string;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      variant="outline"
      size="sm"
      spacing={0}
      value={[value]}
      onValueChange={(next) => {
        const picked = next[0] as T | undefined;
        if (picked) onValueChange(picked);
      }}
      className={cn("max-w-full overflow-x-auto", fill && "w-full *:flex-1", className)}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className="text-muted-foreground aria-pressed:bg-primary/10 aria-pressed:font-semibold aria-pressed:text-primary"
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
