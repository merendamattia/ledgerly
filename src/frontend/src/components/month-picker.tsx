"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatMonthShort, formatMonthYear } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "2026-12" → [2026, 11]. */
const parse = (value: string): [number, number] => {
  const [y, m] = value.split("-").map(Number);
  return [y, m - 1];
};
const key = (year: number, month: number) => `${year}-${String(month + 1).padStart(2, "0")}`;

/**
 * Month field: `[📅 December 2026 ⌄]`, opening a year page of twelve months. `value`, `min` and
 * `max` are "yyyy-mm"; months outside the bounds are disabled.
 */
export function MonthPicker({
  value,
  onChange,
  min,
  max,
}: {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
}) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => parse(value)[0]);
  const minYear = min ? parse(min)[0] : -Infinity;
  const maxYear = max ? parse(max)[0] : Infinity;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Reopening starts on the selected month's year, not the last page browsed.
        if (next) setYear(parse(value)[0]);
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm" className="font-normal">
            <CalendarDays data-icon="inline-start" />
            <span className="capitalize">{formatMonthYear(`${value}-01`)}</span>
            <ChevronDown data-icon="inline-end" className="text-muted-foreground" />
          </Button>
        }
      />
      <PopoverContent align="start" className="w-64 gap-2 p-2">
        <div className="flex items-center justify-between">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("previousYear")}
            disabled={year <= minYear}
            onClick={() => setYear(year - 1)}
          >
            <ChevronLeft />
          </Button>
          <span className="font-mono text-sm font-semibold tabular-nums" aria-live="polite">
            {year}
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("nextYear")}
            disabled={year >= maxYear}
            onClick={() => setYear(year + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, month) => {
            const k = key(year, month);
            const selected = k === value;
            const outside = (min != null && k < min) || (max != null && k > max);
            return (
              <Button
                key={k}
                variant={selected ? "default" : "ghost"}
                size="sm"
                disabled={outside}
                aria-pressed={selected}
                aria-label={formatMonthYear(`${k}-01`)}
                className={cn("capitalize", !selected && "font-normal")}
                onClick={() => {
                  onChange(k);
                  setOpen(false);
                }}
              >
                {formatMonthShort(new Date(year, month, 1))}
              </Button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
