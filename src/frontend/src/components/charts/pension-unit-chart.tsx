"use client";

import { useTranslations } from "next-intl";
import { EChartsAreaChart } from "@/components/evilcharts/charts/echarts-area-chart";
import { formatFixed, monthLabel } from "@/lib/format";

/**
 * Public unit value of the fund's compartment over time. The y axis is scaled to
 * the data (not from zero) so monthly moves of a few cents stay readable.
 */
export function PensionUnitChart({
  data,
  className = "h-[200px] w-full sm:h-[240px]",
}: {
  data: { date: string; price: number }[]; // oldest first
  className?: string;
}) {
  const t = useTranslations("pensionPage");
  const points = data.map((p) => ({ date: monthLabel(p.date), price: p.price }));

  return (
    <EChartsAreaChart
      config={{ price: { label: t("unitValue"), colors: { light: ["var(--primary)"] } } }}
      data={points}
      xDataKey="date"
      className={className}
      curveType="monotone"
      enableHoverHighlight
    >
      <EChartsAreaChart.Grid />
      <EChartsAreaChart.XAxis dataKey="date" hideDots />
      <EChartsAreaChart.YAxis hideDots tickFormatter={(v) => formatFixed(Number(v), 1)} />
      <EChartsAreaChart.Tooltip roundness="xl" valueFormatter={(value) => formatFixed(value, 3)} />
      <EChartsAreaChart.Area dataKey="price" variant="gradient" strokeVariant="solid" strokeWidth={2}>
        <EChartsAreaChart.ActiveDot variant="border" />
      </EChartsAreaChart.Area>
    </EChartsAreaChart>
  );
}
