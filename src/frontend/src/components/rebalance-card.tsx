"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Pencil, Trash2 } from "lucide-react";
import { Bar, BarChart, Cell, LabelList, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  EChartsPieChart,
  type ChartConfig as EvilChartConfig,
} from "@/components/evilcharts/charts/echarts-pie-chart";
import { formatFixed, formatMoney, formatShare } from "@/lib/format";
import { matchTrades } from "@/lib/rebalance";
import { usePrivateNumberFormatter } from "@/components/private-number";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { MoneyAmount } from "@/components/money-amount";
import {
  useRebalanceGroups,
  useCreateRebalanceGroup,
  useUpdateRebalanceGroup,
  useDeleteRebalanceGroup,
  type RebalanceGroup,
} from "@/hooks/use-rebalance";
import type { DashboardData } from "@/hooks/use-dashboard";
import { cn, compareText } from "@/lib/utils";
import { Hint } from "@/components/hint";

type Holding = DashboardData["netWorth"]["holdings"][number];

const TILE_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
];

interface Row {
  key: string;
  name: string;
  detail: string; // symbol(s) under the name
  group: RebalanceGroup | null; // null → unconfigured holding
  tickerIds: string[];
  value: number;
  currentPct: number;
  targetPct: number | null;
  targetValue: number | null;
  deltaPct: number | null;
  action: "BUY" | "SELL" | null;
}

/**
 * Rebalancing card: one row per configured asset group (or ungrouped holding),
 * comparing current vs target allocation. A BUY/SELL action shows when the
 * delta exceeds the group's threshold.
 */
export function RebalanceCard({
  holdings,
  currency,
  className,
}: {
  holdings: Holding[];
  currency: string;
  className?: string;
}) {
  const tr = useTranslations("rebalance");
  const te = useTranslations("enums");
  const groups = useRebalanceGroups();
  const [editing, setEditing] = useState<RebalanceGroup | null>(null);
  const [creating, setCreating] = useState<{ tickerIds: string[] } | null>(null);
  const [detail, setDetail] = useState<Row | null>(null);
  const [planOpen, setPlanOpen] = useState(false);

  const totalValue = useMemo(() => holdings.reduce((s, h) => s + h.value, 0), [holdings]);

  const rows = useMemo<Row[]>(() => {
    const byTicker = new Map<string, Holding[]>();
    for (const h of holdings) {
      byTicker.set(h.tickerId, [...(byTicker.get(h.tickerId) ?? []), h]);
    }
    const grouped = new Set<string>();
    const out: Row[] = [];

    for (const g of groups.data ?? []) {
      const members = g.tickerIds.flatMap((id) => byTicker.get(id) ?? []);
      for (const id of g.tickerIds) grouped.add(id);
      const value = members.reduce((s, h) => s + h.value, 0);
      const currentPct = totalValue > 0 ? (value / totalValue) * 100 : 0;
      const deltaPct = currentPct - g.targetPct;
      out.push({
        key: g.id,
        name: g.name,
        detail: members.map((h) => h.symbol).join(" · ") || tr("assetsCount", { count: g.tickerIds.length }),
        group: g,
        tickerIds: g.tickerIds,
        value,
        currentPct,
        targetPct: g.targetPct,
        targetValue: (g.targetPct / 100) * totalValue,
        deltaPct,
        action:
          Math.abs(deltaPct) >= g.thresholdPct ? (deltaPct > 0 ? "SELL" : "BUY") : null,
      });
    }

    for (const h of holdings) {
      if (grouped.has(h.tickerId) || h.value <= 0) continue;
      out.push({
        key: h.holdingId,
        name: h.name,
        detail: h.symbol,
        group: null,
        tickerIds: [h.tickerId],
        value: h.value,
        currentPct: totalValue > 0 ? (h.value / totalValue) * 100 : 0,
        targetPct: null,
        targetValue: null,
        deltaPct: null,
        action: null,
      });
    }

    return out.sort((a, b) => compareText(a.name, b.name));
  }, [groups.data, holdings, totalValue, tr]);

  const totals = useMemo(
    () => ({
      target: rows.reduce((s, r) => s + (r.targetPct ?? 0), 0),
      current: rows.reduce((s, r) => s + r.currentPct, 0),
      value: rows.reduce((s, r) => s + r.value, 0),
      targetValue: rows.reduce((s, r) => s + (r.targetValue ?? 0), 0),
    }),
    [rows],
  );

  const cellHead =
    "whitespace-nowrap px-0.5 pb-2.5 text-right text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:px-2.5 sm:tracking-wider";
  const cell =
    "whitespace-nowrap border-t px-0.5 py-3 text-right font-mono text-xs tabular-nums sm:px-2.5";

  return (
    <Card className={cn("gap-0 p-4 animate-fu", className)}>
      <div className="mb-3.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-base font-semibold">{tr("title")}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {tr("subtitle")}
          </p>
        </div>
        {/* A text action like "New group →", top right on every width: no filled button. */}
        {rows.some((r) => r.action) ? (
          <button
            type="button"
            onClick={() => setPlanOpen(true)}
            className="relative mt-0.5 shrink-0 rounded-sm text-xs font-semibold whitespace-nowrap text-positive outline-none after:absolute after:-inset-x-2 after:-inset-y-3.5 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {tr("rebalanceNow")} <span aria-hidden>→</span>
          </button>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {tr("noPositions")}
        </p>
      ) : (
        <>
        <CurrentSplitDonut rows={rows} currency={currency} />
        <div className="@container overflow-x-auto">
          <table className="w-full border-collapse sm:min-w-[520px]">
            <thead>
              <tr>
                <th className={cn(cellHead, "px-0 text-left")}>{tr("asset")}</th>
                <th className={cellHead}>{tr("target")}</th>
                <th className={cellHead}>{tr("current")}</th>
                <th className={cn(cellHead, "hidden @3xl:table-cell")}>{tr("value")}</th>
                <th className={cn(cellHead, "hidden @3xl:table-cell")}>{tr("targetVal")}</th>
                <th className={cellHead}>{tr("delta")}</th>
                <th className={cellHead}>{tr("action")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr
                  key={r.key}
                  className="group/row cursor-pointer hover:bg-muted/50"
                  onClick={() =>
                    r.group ? setDetail(r) : setCreating({ tickerIds: r.tickerIds })
                  }
                >
                  <td className={cn(cell, "px-0 text-left font-sans")}>
                    <span className="flex min-w-0 items-center gap-2 text-left sm:gap-2.5">
                      <span
                        className="flex size-6 shrink-0 items-center justify-center rounded-lg font-display text-xs font-semibold text-neutral-950 sm:size-7"
                        style={{ background: TILE_COLORS[i % TILE_COLORS.length] }}
                      >
                        {r.name.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <Hint label={r.name}>
                          <span className="block max-w-[76px] truncate @sm:max-w-[92px] text-xs font-medium sm:max-w-[190px] sm:text-sm">
                            {r.name}
                          </span>
                        </Hint>
                        <span className="block max-w-[76px] truncate @sm:max-w-[92px] font-mono text-xs text-muted-foreground tabular-nums sm:max-w-[190px]">
                          {r.detail}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className={cn(cell, "text-muted-foreground")}>
                    {r.targetPct != null ? `${formatShare(r.targetPct, 1)}` : "—"}
                  </td>
                  <td className={cn(cell, "font-semibold")}>{formatShare(r.currentPct, 1)}</td>
                  <td className={cn(cell, "hidden @3xl:table-cell")}>
                    <MoneyAmount value={r.value} currency={currency} />
                  </td>
                  <td className={cn(cell, "hidden text-muted-foreground @3xl:table-cell")}>
                    {r.targetValue != null ? (
                      <MoneyAmount value={r.targetValue} currency={currency} />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td
                    className={cn(
                      cell,
                      "font-semibold",
                      r.deltaPct == null
                        ? "text-muted-foreground"
                        : r.deltaPct >= 0
                          ? "text-positive"
                          : "text-negative-ink",
                    )}
                  >
                    {r.deltaPct != null
                      ? `${r.deltaPct >= 0 ? "+" : ""}${formatShare(r.deltaPct, 1)}`
                      : "—"}
                  </td>
                  <td className={cell}>
                    {r.action ? (
                      <span
                        className={cn(
                          "rounded-md px-1.5 py-0.5 font-mono text-xs font-bold tracking-wider sm:px-2",
                          r.action === "SELL"
                            ? "bg-negative/10 text-negative-ink"
                            : "bg-positive/10 text-positive",
                        )}
                      >
                        {te(r.action === "SELL" ? "sell" : "buy").toUpperCase()}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                </tr>
              ))}
              <tr>
                <td className={cn(cell, "border-t-2 border-foreground/20 px-0 text-left font-display text-sm font-bold")}>
                  {tr("total")}
                </td>
                <td className={cn(cell, "border-t-2 border-foreground/20 font-bold")}>
                  {formatShare(totals.target, 1)}
                </td>
                <td className={cn(cell, "border-t-2 border-foreground/20 font-bold")}>
                  {formatShare(totals.current, 1)}
                </td>
                <td className={cn(cell, "hidden border-t-2 border-foreground/20 font-bold @3xl:table-cell")}>
                  <MoneyAmount value={totals.value} currency={currency} />
                </td>
                <td className={cn(cell, "hidden border-t-2 border-foreground/20 font-bold @3xl:table-cell")}>
                  <MoneyAmount value={totals.targetValue} currency={currency} />
                </td>
                <td className={cn(cell, "border-t-2 border-foreground/20")} colSpan={2} />
              </tr>
            </tbody>
          </table>
        </div>
        </>
      )}

      {/* Footer like the pillars card: the note on the left, the text action bottom right. */}
      <div className="mt-3 flex items-end justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {totals.target > 0 && Math.round(totals.target * 10) !== 1000
            ? tr("targetsSum", { pct: formatFixed(totals.target, 1) })
            : null}
        </p>
        <button
          type="button"
          onClick={() => setCreating({ tickerIds: [] })}
          className="shrink-0 relative rounded-sm text-xs font-semibold text-positive outline-none after:absolute after:-inset-x-2 after:-inset-y-3.5 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {tr("newGroup")}
        </button>
      </div>

      {creating ? (
        <RebalanceGroupDialog
          holdings={holdings}
          initialTickerIds={creating.tickerIds}
          open
          onOpenChange={(o) => {
            if (!o) setCreating(null);
          }}
        />
      ) : null}
      {editing ? (
        <RebalanceGroupDialog
          holdings={holdings}
          group={editing}
          open
          onOpenChange={(o) => {
            if (!o) setEditing(null);
          }}
        />
      ) : null}
      {planOpen ? (
        <RebalancePlanDialog
          rows={rows}
          currency={currency}
          open
          onOpenChange={(o) => {
            if (!o) setPlanOpen(false);
          }}
        />
      ) : null}
      {detail ? (
        <RebalanceDetailDialog
          row={detail}
          currency={currency}
          open
          onOpenChange={(o) => {
            if (!o) setDetail(null);
          }}
          onEdit={() => {
            const g = detail.group;
            setDetail(null);
            setEditing(g);
          }}
        />
      ) : null}
    </Card>
  );
}

/**
 * Compact donut of the current allocation split, colored to match the table
 * row tiles, with a small current-vs-target legend beside it.
 */
function CurrentSplitDonut({ rows, currency }: { rows: Row[]; currency: string }) {
  const tr = useTranslations("rebalance");
  const { privateText } = usePrivateNumberFormatter();
  const data = rows
    .filter((r) => r.value > 0)
    .map((r, i) => ({ key: r.key, name: r.name, value: r.value, fill: TILE_COLORS[i % TILE_COLORS.length] }));
  if (data.length === 0) return null;
  const chartConfig = Object.fromEntries(
    data.map((d) => [d.key, { label: d.name, colors: { light: [d.fill] } }]),
  ) satisfies EvilChartConfig;
  const total = data.reduce((s, d) => s + d.value, 0);

  // flex-1 + h-full let the donut absorb the card's spare height (the pillars
  // card usually sets the row height), so the table stays pinned at the bottom.
  // Side by side only when the CARD is wide enough (container query, not the viewport): in a
  // half-width column the legend stacks under the donut and names keep their full width.
  return (
    <div className="@container mb-3 flex flex-1 flex-col">
    <div className="flex flex-1 flex-col items-center justify-center gap-4 py-1 @lg:flex-row @lg:gap-x-10">
      <div className="relative size-[150px] shrink-0 sm:size-[180px]">
        <EChartsPieChart
          config={chartConfig}
          data={data}
          dataKey="value"
          nameKey="key"
          className="size-full bg-transparent"
        >
          <EChartsPieChart.Tooltip
            roundness="xl"
            valueFormatter={(value) => privateText(formatMoney(value, currency))}
          />
          <EChartsPieChart.Pie
            innerRadius="55%"
            outerRadius="86%"
            paddingAngle={1.5}
            cornerRadius={6}
          />
        </EChartsPieChart>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5">
          <span className="text-xs leading-none text-muted-foreground">{tr("current")}</span>
          <MoneyAmount
            value={total}
            currency={currency}
            className="block max-w-20 truncate text-center text-xs leading-tight font-semibold tracking-tighter sm:max-w-28 sm:text-sm"
          />
        </div>
      </div>
      <div className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto_auto] content-center items-center gap-x-2 gap-y-2.5 text-xs sm:gap-x-3 @lg:w-auto @lg:shrink">
        {data.map((d) => {
          const row = rows.find((r) => r.key === d.key);
          return (
            <Fragment key={d.key}>
              <span className="size-2.5 rounded-[3px]" style={{ backgroundColor: d.fill }} />
              <Hint label={d.name}>
                <span className="truncate">{d.name}</span>
              </Hint>
              <span className="text-right font-mono font-semibold tabular-nums">
                {formatShare(total > 0 ? (d.value / total) * 100 : 0, 1)}
              </span>
              <span className="text-right font-mono text-muted-foreground tabular-nums">
                {row?.targetPct != null ? `→ ${formatShare(row.targetPct, 1)}` : "—"}
              </span>
            </Fragment>
          );
        })}
      </div>
    </div>
    </div>
  );
}

/**
 * Read-only breakdown for one rebalance row: current vs target weight and value,
 * the drift, and the exact amount to buy/sell to hit the target — with a bar
 * comparing current and target value. "Edit" opens the group's config dialog.
 */
function RebalanceDetailDialog({
  row,
  currency,
  open,
  onOpenChange,
  onEdit,
}: {
  row: Row;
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

/**
 * Actionable "rebalance now" plan: the drifted positions to sell (over target)
 * and the ones to buy (under target) to bring the portfolio back in line —
 * the sell proceeds fund the buys. Only rows past their action threshold appear.
 */
function RebalancePlanDialog({
  rows,
  currency,
  open,
  onOpenChange,
}: {
  rows: Row[];
  currency: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const tr = useTranslations("rebalance");
  const te = useTranslations("enums");
  const sells = rows
    .filter((r) => r.action === "SELL")
    .map((r) => ({ key: r.key, name: r.name, amount: r.value - (r.targetValue ?? r.value) }));
  const buys = rows
    .filter((r) => r.action === "BUY")
    .map((r) => ({ key: r.key, name: r.name, amount: (r.targetValue ?? r.value) - r.value }));
  const { transfers, freeCash, needCash } = matchTrades(sells, buys);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("rebalanceNow")}</DialogTitle>
          <DialogDescription>{tr("planDescription")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2.5">
          {transfers.map((t, i) => (
            <div
              key={`${t.from}-${t.to}-${i}`}
              className="flex items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-sm"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex items-center gap-1.5">
                  <span className="rounded bg-negative/10 px-1.5 py-0.5 font-mono text-xs font-bold tracking-wider text-negative-ink">
                    {te("sell").toUpperCase()}
                  </span>
                  <span className="min-w-0 truncate font-medium">{t.from}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="rounded bg-positive/10 px-1.5 py-0.5 font-mono text-xs font-bold tracking-wider text-positive">
                    {te("buy").toUpperCase()}
                  </span>
                  <span className="min-w-0 truncate font-medium">{t.to}</span>
                </span>
              </span>
              <span className="shrink-0 font-mono text-sm font-semibold tabular-nums">
                <MoneyAmount value={t.amount} currency={currency} />
              </span>
            </div>
          ))}

          {freeCash > 0.5 ? (
            <p className="text-xs text-muted-foreground">
              <span className="font-mono font-semibold tabular-nums">
                <MoneyAmount value={freeCash} currency={currency} />
              </span>{" "}
              {tr("freeCash")}
            </p>
          ) : null}
          {needCash > 0.5 ? (
            <p className="text-xs text-muted-foreground">
              {tr.rich("needCash", {
                amount: () => (
                  <span className="font-mono font-semibold tabular-nums">
                    <MoneyAmount value={needCash} currency={currency} />
                  </span>
                ),
              })}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {tr("done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Create/edit dialog for a rebalance group: pick the assets it aggregates and
 * set the target allocation plus the delta threshold that triggers an action.
 */
function RebalanceGroupDialog({
  holdings,
  group,
  initialTickerIds = [],
  open,
  onOpenChange,
}: {
  holdings: Holding[];
  group?: RebalanceGroup;
  initialTickerIds?: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const tr = useTranslations("rebalance");
  const editing = group != null;
  const single = initialTickerIds.length === 1 && !editing;
  const initialName = single
    ? (holdings.find((h) => h.tickerId === initialTickerIds[0])?.name ?? "")
    : "";
  const [name, setName] = useState(group?.name ?? initialName);
  const [tickerIds, setTickerIds] = useState<string[]>(group?.tickerIds ?? initialTickerIds);
  const [target, setTarget] = useState(group ? String(group.targetPct) : "");
  const [threshold, setThreshold] = useState(group ? String(group.thresholdPct) : "5");
  const create = useCreateRebalanceGroup();
  const update = useUpdateRebalanceGroup();
  const del = useDeleteRebalanceGroup();
  const pending = create.isPending || update.isPending;

  // Tickers already claimed by another group can't be picked twice.
  const groups = useRebalanceGroups();
  const takenElsewhere = useMemo(() => {
    const taken = new Set<string>();
    for (const g of groups.data ?? []) {
      if (g.id === group?.id) continue;
      for (const id of g.tickerIds) taken.add(id);
    }
    return taken;
  }, [groups.data, group?.id]);

  const uniqueHoldings = useMemo(() => {
    const seen = new Set<string>();
    return holdings.filter((h) => !seen.has(h.tickerId) && seen.add(h.tickerId));
  }, [holdings]);

  function toggle(tickerId: string) {
    setTickerIds((ids) =>
      ids.includes(tickerId) ? ids.filter((i) => i !== tickerId) : [...ids, tickerId],
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      name,
      targetPct: Number(target),
      thresholdPct: Number(threshold),
      tickerIds,
    };
    const opts = {
      onSuccess: () => {
        toast.success(editing ? tr("groupUpdated") : tr("targetSet"));
        onOpenChange(false);
      },
      onError: (err: Error) => toast.error(err.message),
    };
    if (editing) update.mutate({ id: group.id, ...payload }, opts);
    else create.mutate(payload, opts);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? tr("editGroup") : tr("newGroupTitle")}</DialogTitle>
          <DialogDescription>{tr("groupDescription")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="rb-name">{tr("name")}</FieldLabel>
              <Input
                id="rb-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tr("namePlaceholder")}
                required
              />
            </Field>
            <Field>
              <FieldLabel>{tr("assets")}</FieldLabel>
              <div className="flex max-h-44 flex-col overflow-auto rounded-lg border">
                {uniqueHoldings.map((h) => {
                  const checked = tickerIds.includes(h.tickerId);
                  const disabled = takenElsewhere.has(h.tickerId);
                  return (
                    <button
                      key={h.tickerId}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggle(h.tickerId)}
                      className={cn(
                        "flex items-center gap-2.5 border-b px-3 py-2 text-left text-sm last:border-b-0",
                        disabled ? "opacity-40" : "hover:bg-muted/60",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded border border-muted-foreground/60 text-xs text-background",
                          checked && "border-foreground bg-foreground",
                        )}
                      >
                        {checked ? "✓" : ""}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{h.name}</span>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {h.symbol}
                      </span>
                    </button>
                  );
                })}
              </div>
              <FieldDescription>
                {tickerIds.length > 1
                  ? tr("assetsSummed")
                  : tr("assetsPickMore")}
                {takenElsewhere.size > 0 ? ` ${tr("assetsTaken")}` : ""}
              </FieldDescription>
            </Field>
            <div className="grid grid-cols-2 gap-3.5">
              <Field>
                <FieldLabel htmlFor="rb-target">{tr("targetPct")}</FieldLabel>
                <Input
                  id="rb-target"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="rb-threshold">{tr("thresholdPct")}</FieldLabel>
                <Input
                  id="rb-threshold"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  required
                />
              </Field>
            </div>
            <FieldDescription>
              {tr("thresholdHint")}
            </FieldDescription>
            <DialogFooter className="flex-row items-center justify-between sm:justify-between">
              {editing ? (
                <ConfirmDialog
                  title={tr("removeTitle")}
                  description={tr("removeDescription", { name: group.name })}
                  confirmLabel={tr("remove")}
                  onConfirm={() =>
                    del.mutate(group.id, {
                      onSuccess: () => {
                        toast.success(tr("groupRemoved"));
                        onOpenChange(false);
                      },
                      onError: (e) => toast.error(e.message),
                    })
                  }
                  trigger={
                    <Button type="button" variant="ghost" className="text-negative-ink">
                      <Trash2 data-icon="inline-start" />
                      {tr("remove")}
                    </Button>
                  }
                />
              ) : (
                <span />
              )}
              <Button type="submit" disabled={pending || tickerIds.length === 0}>
                {editing ? tr("saveChanges") : tr("create")}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}
