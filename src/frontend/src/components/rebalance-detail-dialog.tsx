"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { Bar, BarChart, Cell, LabelList, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatMoney, formatShare } from "@/lib/format";
import { usePrivateNumberFormatter } from "@/components/private-number";
import { Button } from "@/components/ui/button";
import { MoneyAmount } from "@/components/money-amount";
import { cn } from "@/lib/utils";
import type { RebalanceRow } from "@/components/rebalance-card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Read-only breakdown for one rebalance row: current vs target weight and value,
 * the drift, and the exact amount to buy/sell to hit the target — with a bar
 * comparing current and target value. "Edit" opens the group's config dialog.
 */
export default function RebalanceDetailDialog({
  row,
  currency,
  open,
  onOpenChange,
  onEdit,
}: {
  row: RebalanceRow;
  currency: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
}) {
  const tr = useTranslations("rebalance");
  const { privateText } = usePrivateNumberFormatter();
  const target = row.targetValue ?? row.value;
  const trade = target - row.value; // > 0 → buy, < 0 → sell
  const onTarget = Math.abs(trade) < 1;

  const chartConfig = { value: { label: tr("value"), color: "var(--chart-1)" } } satisfies ChartConfig;
  const chartData = [
    { label: tr("current"), value: row.value, fill: "var(--chart-1)" },
    { label: tr("target"), value: target, fill: "var(--chart-3)" },
  ];

  const stats: { label: string; node: ReactNode; tone?: string }[] = [
    { label: tr("current"), node: `${formatShare(row.currentPct, 1)}` },
    { label: tr("target"), node: row.targetPct != null ? `${formatShare(row.targetPct, 1)}` : "—" },
    { label: tr("currentValue"), node: <MoneyAmount value={row.value} currency={currency} /> },
    { label: tr("targetValue"), node: <MoneyAmount value={target} currency={currency} /> },
    {
      label: tr("delta"),
      node:
        row.deltaPct != null
          ? `${row.deltaPct >= 0 ? "+" : ""}${formatShare(row.deltaPct, 1)}`
          : "—",
      tone:
        row.deltaPct == null
          ? "text-muted-foreground"
          : row.deltaPct >= 0
            ? "text-positive"
            : "text-negative-ink",
    },
    {
      label: tr("toTrade"),
      node: onTarget ? (
        tr("onTarget")
      ) : (
        <MoneyAmount value={Math.abs(trade)} currency={currency} />
      ),
      tone: onTarget ? "text-muted-foreground" : trade > 0 ? "text-positive" : "text-negative-ink",
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{row.name}</DialogTitle>
          <DialogDescription className="font-mono text-xs tabular-nums">
            {row.detail}
          </DialogDescription>
        </DialogHeader>

        <div
          className={cn(
            "rounded-lg px-4 py-3 text-sm",
            onTarget
              ? "bg-muted text-muted-foreground"
              : trade > 0
                ? "bg-positive/10 text-positive"
                : "bg-negative/10 text-negative-ink",
          )}
        >
          {onTarget ? (
            tr("onTargetMessage")
          ) : (
            <>
              {tr.rich(trade > 0 ? "reachBuy" : "reachSell", {
                amount: () => (
                  <span className="font-mono font-semibold tabular-nums">
                    <MoneyAmount value={Math.abs(trade)} currency={currency} />
                  </span>
                ),
              })}
            </>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg border bg-card px-3 py-2.5">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {s.label}
              </p>
              <p className={cn("mt-1 font-mono text-sm font-semibold tabular-nums", s.tone)}>
                {s.node}
              </p>
            </div>
          ))}
        </div>

        <ChartContainer config={chartConfig} className="h-[120px] w-full">
          <BarChart data={chartData} layout="vertical" margin={{ left: 4, right: 64 }}>
            <YAxis
              type="category"
              dataKey="label"
              tickLine={false}
              axisLine={false}
              width={58}
              tick={{ fontSize: 12 }}
            />
            <XAxis type="number" hide />
            <ChartTooltip
              content={
                <ChartTooltipContent formatter={(v) => privateText(formatMoney(Number(v), currency))} />
              }
            />
            <Bar dataKey="value" radius={5} barSize={24}>
              {chartData.map((c) => (
                <Cell key={c.label} fill={c.fill} />
              ))}
              <LabelList
                dataKey="value"
                position="right"
                className="fill-foreground font-mono text-xs tabular-nums"
                formatter={(v: ReactNode) => privateText(formatMoney(Number(v), currency))}
              />
            </Bar>
          </BarChart>
        </ChartContainer>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onEdit}>
            <Pencil data-icon="inline-start" />
            {tr("edit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
