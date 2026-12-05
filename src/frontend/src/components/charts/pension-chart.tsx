"use client";

import { useTranslations } from "next-intl";
import { EChartsAreaChart } from "@/components/evilcharts/charts/echarts-area-chart";
import { compactMoney, formatMoney, shortDate } from "@/lib/format";
import {
  PRIVATE_COMPACT_PLACEHOLDER,
  usePrivateNumberFormatter,
} from "@/components/private-number";

type Point = {
  date: string;
  tfr: number;
  employee: number;
  employer: number;
  contributed: number;
  value: number | null;
  covered: number;
};

/**
 * Stacked pension history: cumulative TFR, employee and employer contributions,
 * topped by the return layer (official value − contributions it includes), so the
 * top of the stack is the fund value plus any contribution credited after it.
 */
export function PensionChart({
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
  const t = useTranslations("pensionPage");
  const { privateText } = usePrivateNumberFormatter();
  const points = data.map((p) => ({
    date: shortDate(p.date),
    tfr: p.tfr,
    employee: p.employee,
    employer: p.employer,
    // Return = official value − contributions it already includes; later ones stay
    // as contributions until the next statement, so they never read as a loss.
    performance: p.value == null ? 0 : p.value - p.covered,
  }));

  return (
    <EChartsAreaChart
      config={{
        tfr: { label: t("tfr"), colors: { light: ["var(--chart-3)"] } },
        employee: { label: t("employee"), colors: { light: ["var(--chart-4)"] } },
        employer: { label: t("employer"), colors: { light: ["var(--chart-5)"] } },
        performance: { label: t("return"), colors: { light: ["var(--positive)"] } },
      }}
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
      <EChartsAreaChart.Legend align="left" verticalAlign="top" variant="rounded-square" />
      <EChartsAreaChart.Area dataKey="tfr" variant="gradient" strokeVariant="solid" strokeWidth={1.5} />
      <EChartsAreaChart.Area dataKey="employee" variant="gradient" strokeVariant="solid" strokeWidth={1.5} />
      <EChartsAreaChart.Area dataKey="employer" variant="gradient" strokeVariant="solid" strokeWidth={1.5} />
      <EChartsAreaChart.Area dataKey="performance" variant="gradient" strokeVariant="solid" strokeWidth={2}>
        <EChartsAreaChart.ActiveDot variant="border" />
      </EChartsAreaChart.Area>
    </EChartsAreaChart>
  );
}
