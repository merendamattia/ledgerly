"use client";

import { useMemo, useRef } from "react";
import { getInstanceByDom } from "echarts/core";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/hint";
import { useTranslations } from "next-intl";
import {
  EChartsSankeyChart,
  type ChartConfig,
  type SankeyData,
} from "@/components/evilcharts/charts/echarts-sankey-chart";
import { usePrivateNumberFormatter } from "@/components/private-number";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatMoney, titleCase } from "@/lib/format";

export interface SankeyFlow {
  label: string;
  value: number;
}

const TOP_N = 5;

/** Collapses a flow list to the top entries plus an aggregated "Other" row. */
function collapse(items: SankeyFlow[], otherLabel: string, limit = TOP_N): SankeyFlow[] {
  const sorted = [...items].sort((a, b) => b.value - a.value);
  if (sorted.length <= limit + 1) return sorted;
  const rest = sorted.slice(limit).reduce((total, item) => total + item.value, 0);
  return [...sorted.slice(0, limit), { label: otherLabel, value: rest }];
}

/** Renders income, savings, investments and spending as an EvilCharts Sankey. */
export function CashFlowSankey({
  income,
  expense,
  investments = [],
  sources,
  expenses,
  currency,
  className,
  isLoading = false,
  fileName = "cash-flow",
}: {
  income: number;
  expense: number;
  investments?: SankeyFlow[];
  sources: SankeyFlow[];
  expenses: SankeyFlow[];
  currency: string;
  className?: string;
  isLoading?: boolean;
  /** Downloaded image name, without extension. */
  fileName?: string;
}) {
  const t = useTranslations("charts");
  const cashflow = useTranslations("cashflow");
  const { privateText } = usePrivateNumberFormatter();
  const isMobile = useIsMobile();
  const plotRef = useRef<HTMLDivElement>(null);
  const money = (value: number) => privateText(formatMoney(value, currency));

  const { data, config, rows } = useMemo(() => {
    const nodes: SankeyData["nodes"] = [];
    const links: SankeyData["links"] = [];
    const chartConfig: ChartConfig = {};
    const addNode = (name: string, label: string, color: string) => {
      const index = nodes.push({ name }) - 1;
      chartConfig[name] = { label: titleCase(label), colors: { light: [color] } };
      return index;
    };

    const inflow = collapse(sources, t("other"), isMobile ? 4 : TOP_N);
    const investmentOutflow = collapse(investments, t("other"), isMobile ? 4 : TOP_N);
    const invested = investments.reduce((total, item) => total + item.value, 0);
    const net = Math.max(0, income - expense - invested);
    const hub = addNode("cash", t("cashAvailable"), "var(--positive)");

    inflow.forEach((item, index) => {
      const source = addNode(`income-${index}`, item.label, `var(--chart-${(index % 2) + 1})`);
      links.push({ source, target: hub, value: item.value });
    });

    if (net > 0) {
      const savings = addNode("savings", t("netSavings"), "var(--primary)");
      links.push({ source: hub, target: savings, value: net });
    }

    investmentOutflow.forEach((item, index) => {
      const target = addNode(`investment-${index}`, item.label, "var(--accent-gold)");
      links.push({ source: hub, target, value: item.value });
    });

    expenses.forEach((item, index) => {
      const target = addNode(`expense-${index}`, item.label, `var(--chart-${(index % 4) + 3})`);
      links.push({ source: hub, target, value: item.value });
    });

    // Tallest column: the targets of the hub (savings, investments, expenses) or the sources.
    const targets = (net > 0 ? 1 : 0) + investmentOutflow.length + expenses.length;
    return { data: { nodes, links }, config: chartConfig, rows: Math.max(targets, inflow.length) };
  }, [expense, expenses, income, investments, isMobile, sources, t]);

  // A gap at least one label tall: desktop labels are two lines (name + value), mobile one.
  const nodeGap = isMobile ? 20 : 34;

  if (!data.links.length && !isLoading) {
    return <p className="py-12 text-center text-sm text-muted-foreground">{t("noCashFlow")}</p>;
  }

  return (
    <div className={className}>
      <p className="mb-2 text-right text-xs text-muted-foreground sm:hidden">
        {t("swipe")}
      </p>
      {/* The download icon sits inside the plot's top-right corner, outside the scroller so it stays put. */}
      <div className="relative">
        <Hint label={t("downloadImage")} side="left">
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={isLoading}
            aria-label={t("downloadImage")}
            className="absolute top-2 right-1 z-10 text-muted-foreground max-sm:size-11"
            onClick={() => void saveImage(plotRef.current, fileName)}
          >
            <Download />
          </Button>
        </Hint>
        <div
          ref={plotRef}
          role="region"
          aria-label={cashflow("title")}
          tabIndex={0}
          className="-mx-1 overflow-x-auto rounded-xl border border-border/60 bg-muted/25 focus-visible:outline-ring"
        >
          {/* The plot grows with the tallest column so every label keeps its own row. */}
          <div
            className="min-w-[560px] p-2 sm:min-w-0 sm:p-3"
            style={{ height: Math.max(isMobile ? 380 : 460, rows * nodeGap + 120) }}
          >
            <EChartsSankeyChart
              data={data}
              config={config}
              className="h-full w-full"
              nodeWidth={isMobile ? 10 : 14}
              nodePadding={nodeGap}
              linkCurvature={0.55}
              isLoading={isLoading}
            >
              <EChartsSankeyChart.Tooltip roundness="xl" valueFormatter={money} />
              <EChartsSankeyChart.Link variant="gradient" />
              <EChartsSankeyChart.Node radius={5} isClickable>
                <EChartsSankeyChart.NodeLabel
                  position="outside"
                  showValues={!isMobile}
                  valueFormatter={money}
                />
              </EChartsSankeyChart.Node>
            </EChartsSankeyChart>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Saves the rendered Sankey as a PNG on the card's own background. Phones get the share sheet
 * ("Save image" puts it in the gallery); elsewhere the file downloads.
 */
async function saveImage(plot: HTMLElement | null, fileName: string) {
  const mount = plot?.querySelector<HTMLElement>("[_echarts_instance_]");
  const chart = mount ? getInstanceByDom(mount) : undefined;
  if (!plot || !chart) return;
  const surface = plot.closest<HTMLElement>("[data-slot=card]") ?? plot;
  const url = chart.getDataURL({
    type: "png",
    pixelRatio: 2,
    backgroundColor: getComputedStyle(surface).backgroundColor,
  });
  const file = new File([await (await fetch(url)).blob()], `${fileName}.png`, { type: "image/png" });
  // Touch devices only: desktop share sheets would replace a plain download.
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      // Closing the share sheet is a choice, not a failure.
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  // Safari and Firefox read the URL after click() returns.
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
