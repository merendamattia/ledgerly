"use client";

import { cn } from "@/lib/utils";

export const PERIODS = [
  { value: "1M", label: "1M" },
  { value: "3M", label: "3M" },
  { value: "YTD", label: "YTD" },
  { value: "1Y", label: "1Y" },
  { value: "Max", label: "Max" },
] as const;
export type Period = (typeof PERIODS)[number]["value"];

const PERIOD_DAYS: Record<string, number> = { "1M": 30, "3M": 90, "1Y": 365 };

/** Oldest ISO day the period includes, counted back from `end` (today by default); null for Max. */
export function periodCutoff(period: string, end: Date = new Date()): string | null {
  if (period === "Max") return null;
  const d = new Date(end);
  d.setUTCHours(0, 0, 0, 0);
  if (period === "YTD") return `${d.getUTCFullYear()}-01-01`;
  d.setUTCDate(d.getUTCDate() - (PERIOD_DAYS[period] ?? 365));
  return d.toISOString().slice(0, 10);
}

/**
 * Window of a sparse (monthly/quarterly) series: counted back from its last
 * point and anchored on the last point before the cutoff, so "1M" on month-end
 * values still draws last month → this month. Falls back to everything when the
 * window would hold fewer than two points.
 */
export function sparseWindow<T extends { date: string }>(points: T[], period: string): T[] {
  const last = points.at(-1);
  const cutoff = last ? periodCutoff(period, new Date(last.date)) : null;
  if (!cutoff) return points;
  const from = points.findLastIndex((p) => p.date < cutoff);
  const window = points.slice(Math.max(from, 0));
  return window.length >= 2 ? window : points;
}

/** Compact 1M · 3M · YTD · 1Y · Max pill switch used above Wealth charts. */
export function PeriodFilter({
  value,
  onChange,
  maxLabel,
  className,
}: {
  value: string;
  onChange: (period: Period) => void;
  maxLabel: string;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-5 gap-0.5 rounded-lg bg-muted p-0.5 sm:flex", className)}>
      {PERIODS.map((p) => (
        <button
          key={p.value}
          type="button"
          aria-pressed={value === p.value}
          onClick={() => onChange(p.value)}
          className={cn(
            "min-w-0 rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors sm:px-2",
            value === p.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {p.value === "Max" ? maxLabel : p.label}
        </button>
      ))}
    </div>
  );
}
