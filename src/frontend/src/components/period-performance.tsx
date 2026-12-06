"use client";

import { TrendingDown, TrendingUp } from "lucide-react";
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
 * The change over the chart's period, read as one sentence:
 * "↗ +25.828 € (+292,64%) da inizio anno". Amount and percent take the
 * direction's color; the period is written out in muted words.
 */
export function PeriodPerformance({
  pct,
  amount,
  currency = "EUR",
  period,
  amountText,
  periodLabel,
  className,
}: {
  pct: number;
  amount: number;
  currency?: string;
  period?: string;
  /** Preformatted signed change, for figures that aren't money (e.g. unit values). */
  amountText?: string;
  /** Written-out period, when it isn't one of the `periods.since` keys (e.g. "vs today"). */
  periodLabel?: string;
  className?: string;
}) {
  const t = useTranslations("periods.since");
  const isNegative = amount < 0 || (amount === 0 && pct < 0);
  const Icon = isNegative ? TrendingDown : TrendingUp;
  return (
    <p className={cn("flex flex-wrap items-center gap-x-1.5 text-sm", className)}>
      <span className={cn("inline-flex flex-wrap items-center gap-x-1.5 font-semibold", isNegative ? "text-negative-ink" : "text-positive")}>
        <Icon className="size-4 shrink-0" aria-hidden />
        <PrivateNumber text={amountText ?? signedMoney(amount, currency)} className="whitespace-nowrap tabular-nums" />
        <PrivateNumber text={`(${formatPercent(pct)})`} className="font-medium whitespace-nowrap tabular-nums" />
      </span>
      <span className="text-muted-foreground">{periodLabel ?? t(period as "1M")}</span>
    </p>
  );
}
