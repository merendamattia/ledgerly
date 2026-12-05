"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import {
  EChartsAreaChart,
  type ChartConfig,
} from "@/components/evilcharts/charts/echarts-area-chart";
import { compactMoney, formatMoney, shortDate } from "@/lib/format";
import {
  PRIVATE_COMPACT_PLACEHOLDER,
  usePrivateNumberFormatter,
} from "@/components/private-number";

/**
 * Renders historical net worth as an area chart. When points carry an
 * `invested` amount, a flat grey line tracks contributed capital so the gap
 * to the value area reads as gain/loss.
 */
export function NetWorthChart({
  data,
  currency,
  className = "h-[200px] w-full sm:h-[240px]",
  valueLabel,
  isLoading = false,
}: {
  data: { date: string; totalValue: number; invested?: number }[];
  currency: string;
  className?: string;
  valueLabel?: string;
  isLoading?: boolean;
}) {
  const t = useTranslations("charts");
  const chartConfig = useMemo(
    () =>
      ({
        totalValue: { label: valueLabel ?? t("netWorth"), colors: { light: ["var(--primary)"] } },
        invested: { label: t("invested"), colors: { light: ["var(--muted-foreground)"] } },
        performance: { label: t("return"), colors: { light: ["var(--primary)"] } },
      }) satisfies ChartConfig,
    [t, valueLabel],
  );
  const { privateText } = usePrivateNumberFormatter();
  const hasInvested = data.some((d) => d.invested != null);
  const points = data.map((d) => ({
    date: shortDate(d.date),
    totalValue: d.totalValue,
    invested: d.invested ?? 0,
    performance: d.totalValue - (d.invested ?? 0),
  }));

  return (
    <EChartsAreaChart
      config={chartConfig}
      data={points}
      className={className}
      xDataKey="date"
      curveType="monotone"
      stackType="stacked"
      enableHoverHighlight
      isLoading={isLoading}
    >
      <EChartsAreaChart.Grid />
      <EChartsAreaChart.XAxis dataKey="date" hideDots />
      <EChartsAreaChart.YAxis
        hideDots
        tickFormatter={(v) =>
          privateText(compactMoney(Number(v), currency), PRIVATE_COMPACT_PLACEHOLDER)
        }
      />
      <EChartsAreaChart.Tooltip
        roundness="xl"
        valueFormatter={(value) => privateText(formatMoney(value, currency))}
      />
      {/* Two stacked series need names: grey is contributed capital, green the return on top. */}
      {/* The key lives in the card header (ChartHeader legend), beside the figures. */}
      {hasInvested ? (
        <EChartsAreaChart.Area
          dataKey="invested"
          variant="gradient"
          strokeVariant="solid"
          strokeWidth={1.5}
        >
          <EChartsAreaChart.ActiveDot variant="border" />
        </EChartsAreaChart.Area>
      ) : null}
      {hasInvested ? (
        <EChartsAreaChart.Area
          dataKey="performance"
          variant="gradient"
          strokeVariant="solid"
          strokeWidth={2}
        >
          <EChartsAreaChart.ActiveDot variant="border" />
        </EChartsAreaChart.Area>
      ) : (
        <EChartsAreaChart.Area
          dataKey="totalValue"
          variant="gradient"
          strokeVariant="solid"
          strokeWidth={2}
        >
          <EChartsAreaChart.ActiveDot variant="border" />
        </EChartsAreaChart.Area>
      )}
    </EChartsAreaChart>
  );
}
