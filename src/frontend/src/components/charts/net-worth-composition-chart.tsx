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

type Point = {
  date: string;
  cash: number;
  credits: number;
  otherAssets: number;
  pension?: number;
  investments: number;
};

/** Stacked net-worth composition of tracked assets, excluding liabilities. */
export function NetWorthCompositionChart({
  data,
  currency,
  className = "h-[220px] w-full sm:h-[240px]",
  isLoading = false,
}: {
  data: Point[];
  currency: string;
  className?: string;
  isLoading?: boolean;
}) {
  const t = useTranslations("charts");
  const te = useTranslations("enums");
  const chartConfig = useMemo(
    () =>
      ({
        investments: { label: t("investments"), colors: { light: ["var(--positive)"] } },
        cash: { label: te("liquidity"), colors: { light: ["var(--chart-3)"] } },
        credits: { label: te("credits"), colors: { light: ["var(--chart-4)"] } },
        otherAssets: { label: te("otherAssets"), colors: { light: ["var(--chart-5)"] } },
        pension: { label: t("pension"), colors: { light: ["var(--chart-6)"] } },
      }) satisfies ChartConfig,
    [t, te],
  );
  const { privateText } = usePrivateNumberFormatter();
  const points = data.map((p) => ({
    date: shortDate(p.date),
    cash: p.cash,
    credits: p.credits,
    otherAssets: p.otherAssets,
    pension: p.pension ?? 0,
    investments: p.investments,
  }));

  return (
    <EChartsAreaChart
      config={chartConfig}
      data={points}
      xDataKey="date"
      className={className}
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
      <EChartsAreaChart.Legend
        align="left"
        verticalAlign="top"
        variant="rounded-square"
      />
      <EChartsAreaChart.Area
        dataKey="cash"
        variant="gradient"
        strokeVariant="solid"
        strokeWidth={1.5}
      />
      <EChartsAreaChart.Area
        dataKey="credits"
        variant="gradient"
        strokeVariant="solid"
        strokeWidth={1.5}
      />
      <EChartsAreaChart.Area
        dataKey="otherAssets"
        variant="gradient"
        strokeVariant="solid"
        strokeWidth={1.5}
      />
      <EChartsAreaChart.Area
        dataKey="pension"
        variant="gradient"
        strokeVariant="solid"
        strokeWidth={1.5}
      />
      <EChartsAreaChart.Area
        dataKey="investments"
        variant="gradient"
        strokeVariant="solid"
        strokeWidth={1.8}
      />
    </EChartsAreaChart>
  );
}
