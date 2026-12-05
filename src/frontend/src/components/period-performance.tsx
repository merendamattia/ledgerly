"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatMoney, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PrivateNumber } from "@/components/private-number";

/** Formats a signed monetary return while preserving the absolute currency format. */
function signedMoney(value: number, currency: string): string {
  if (value === 0) return formatMoney(0, currency);
  return `${value > 0 ? "+" : "−"}${formatMoney(Math.abs(value), currency)}`;
}

/**
 * Inline period change set beside a chart's figure: arrow, percent and amount in
 * the direction's color, then the period in muted text. No pill, one line.
 */
export function PeriodPerformance({
  pct,
  amount,
  currency = "EUR",
  period,
  amountText,
  className,
}: {
  pct: number;
  amount: number;
  currency?: string;
  period: string;
  /** Preformatted signed change, for figures that aren't money (e.g. unit values). */
  amountText?: string;
  className?: string;
}) {
  const t = useTranslations("common");
  const isNegative = pct < 0;
  const Icon = isNegative ? ArrowDownRight : ArrowUpRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap",
        isNegative ? "text-negative-ink" : "text-positive",
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="font-mono tabular-nums">{formatPercent(pct)}</span>
      <span className="font-mono tabular-nums opacity-80">
        <PrivateNumber text={amountText ?? signedMoney(amount, currency)} />
      </span>
      <span className="text-xs font-medium text-muted-foreground">
        {period === "Max" ? t("sinceStart") : period}
      </span>
    </span>
  );
}
