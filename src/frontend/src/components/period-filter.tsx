"use client";

import { useTranslations } from "next-intl";
import { ChartMenu, type ChartMenuSection } from "@/components/chart-menu";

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

/** Period names in words ("Da inizio anno"), keyed by period value. */
export function usePeriodLabels(): Record<Period, string> {
  const t = useTranslations("periods.label");
  return Object.fromEntries(PERIODS.map((p) => [p.value, t(p.value)])) as Record<Period, string>;
}

/** The chart-menu section for the period window, with each period in words. */
export function periodSection(
  value: string,
  onChange: (period: Period) => void,
  label: string,
  labels: Record<Period, string>,
): ChartMenuSection {
  return {
    label,
    value,
    options: PERIODS.map((p) => ({ value: p.value, label: labels[p.value] })),
    onChange: (next) => onChange(next as Period),
  };
}

/** Period menu for a chart card header (Wealth, Pension). */
export function PeriodFilter({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (period: Period) => void;
  className?: string;
}) {
  const t = useTranslations("filters");
  const labels = usePeriodLabels();
  return <ChartMenu sections={[periodSection(value, onChange, t("period"), labels)]} className={className} />;
}
