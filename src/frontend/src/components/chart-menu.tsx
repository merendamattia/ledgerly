"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface ChartMenuSection {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}

/**
 * The one control a chart card carries: a small ghost button summarising the
 * current period ("YTD") that opens a menu with a radio group per
 * option (period, view, flow). Keeps the chart itself free of control rows.
 */
export function ChartMenu({ sections, className }: { sections: ChartMenuSection[]; className?: string }) {
  // The trigger names the period only: the view is already visible in the chart itself.
  const summary = sections[0]?.options.find((option) => option.value === sections[0].value)?.label ?? "";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className={className}
            aria-label={`${sections.map((s) => s.label).join(", ")}: ${summary}`}
          />
        }
      >
        <span className="tabular-nums">{summary}</span>
        <ChevronDown data-icon="inline-end" className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        {sections.map((section, index) => (
          <DropdownMenuGroup key={section.label}>
            {index > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuLabel>{section.label}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={section.value} onValueChange={(next) => section.onChange(next as string)}>
              {section.options.map((option) => (
                <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick>
                  {option.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
