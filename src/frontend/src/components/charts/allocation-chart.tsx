"use client";

import { useTranslations } from "next-intl";
import {
  EChartsPieChart,
  type ChartConfig,
} from "@/components/evilcharts/charts/echarts-pie-chart";
import { formatMoney, truncate } from "@/lib/format";
import { MoneyAmount } from "@/components/money-amount";
import { usePrivateNumberFormatter } from "@/components/private-number";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Hint } from "@/components/hint";

const PALETTE = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
];

// Default label keys for the asset-class view (Overview). Per-position callers
// pass their own `labels` map (holdingId → name).
const LABEL_KEYS = {
  CASH: "cash",
  CREDIT: "credits",
  OTHER_ASSET: "otherAssets",
  PENSION: "pension",
  EQUITY: "equity",
  ETF: "etf",
  CRYPTO: "crypto",
  BOND: "bonds",
  COMMODITY: "commodities",
} as const;

/** Renders a donut chart and legend for asset allocation totals. */
export function AllocationChart({
  allocation,
  currency,
  labels,
  isLoading = false,
  emptyText,
  colors = PALETTE,
  layout = "vertical",
}: {
  allocation: Record<string, number>;
  currency: string;
  labels?: Record<string, string>;
  isLoading?: boolean;
  emptyText?: string;
  colors?: readonly string[];
  layout?: "vertical" | "responsive";
}) {
  const t = useTranslations("charts.allocation");
  const { privateText } = usePrivateNumberFormatter();
  const isMobile = useIsMobile();
  const data = Object.entries(allocation)
    .filter(([, value]) => value > 0)
    .sort(([, a], [, b]) => b - a)
    .map(([key, value], i) => ({
      key,
      name:
        labels?.[key] ??
        (key in LABEL_KEYS
          ? t(LABEL_KEYS[key as keyof typeof LABEL_KEYS])
          : key),
      value,
      fill: colors[i % colors.length],
    }));

  const total = data.reduce((sum, d) => sum + d.value, 0);

  const chartConfig = Object.fromEntries(
    data.map((d) => [d.key, { label: d.name, colors: { light: [d.fill] } }]),
  ) satisfies ChartConfig;

  if (data.length === 0 && !isLoading) {
    return (
      <div className="flex h-[240px] items-center justify-center text-sm text-muted-foreground">
        {emptyText ?? t("noAssets")}
      </div>
    );
  }

  return (
    <div className="@container">
      <div
        className={cn(
          "flex flex-col items-center gap-4 @lg:flex-row @lg:gap-8",
          layout === "responsive" &&
            "lg:grid lg:grid-cols-[minmax(12rem,0.8fr)_minmax(0,1.2fr)] lg:gap-10",
        )}
      >
        <div className="relative lg:justify-self-center">
          <EChartsPieChart
            config={chartConfig}
            data={data}
            dataKey="value"
            nameKey="key"
            isLoading={isLoading}
            className="aspect-square h-[160px] bg-transparent p-0 sm:h-[176px] sm:p-0"
          >
            <EChartsPieChart.Tooltip
              roundness="xl"
              valueFormatter={(value) =>
                privateText(formatMoney(value, currency))
              }
            />
            <EChartsPieChart.Pie
              innerRadius={isMobile ? 48 : 56}
              outerRadius={isMobile ? 76 : 86}
              paddingAngle={1.5}
              cornerRadius={6}
            />
          </EChartsPieChart>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5">
            <span className="text-xs leading-none text-muted-foreground">{t("total")}</span>
            {/* Mono digits are wide: tight tracking keeps the total inside the hole. */}
            <MoneyAmount
              value={total}
              currency={currency}
              className="block max-w-[7rem] truncate text-center text-base leading-tight font-semibold tracking-tighter"
            />
          </div>
        </div>

        <ul className="grid w-full gap-1.5">
          {data.map((d) => (
            <li key={d.key} className="flex items-center gap-2.5 text-sm">
              <span
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: d.fill }}
              />
              <Hint label={d.name}>
                <span className="min-w-0 flex-1 truncate">{truncate(d.name, 20)}</span>
              </Hint>
              <span className="shrink-0 font-mono font-semibold tabular-nums">
                {total > 0 ? Math.round((d.value / total) * 100) : 0}%
              </span>
              <span className="min-w-[56px] shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums sm:min-w-[64px]">
                <MoneyAmount value={d.value} currency={currency} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
