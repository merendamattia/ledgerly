"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { AccountsLedger } from "@/components/accounts-ledger";
import { PensionWorkbench } from "@/components/pension-workbench";
import type { SelectedTicker } from "@/components/ticker-search";
import { MoneyAmount } from "@/components/money-amount";
import { PrivateNumber } from "@/components/private-number";
import { PeriodPerformance } from "@/components/period-performance";
import { ChartHeader } from "@/components/chart-header";
import { NetWorthChart } from "@/components/charts/net-worth-chart";
import { PeriodFilter, periodCutoff } from "@/components/period-filter";
import { AllocationChart } from "@/components/charts/allocation-chart";
import { RebalanceCard } from "@/components/rebalance-card";
import { PillarsCard } from "@/components/pillars-card";
import { useDashboard, type DashboardData } from "@/hooks/use-dashboard";
import { useInvestmentHistory } from "@/hooks/use-investments";
import { formatNumber, formatPercent, formatShare } from "@/lib/format";
import { cn, compareText } from "@/lib/utils";
import { useLocaleLabels } from "@/hooks/use-locale-labels";
import { Hint } from "@/components/hint";
import { ArrowDown, ArrowUp } from "lucide-react";
import { sortPositions, type PositionSortKey } from "@/lib/positions";

const PositionTransactionsDialog = dynamic(
  () => import("@/components/position-transactions-dialog").then((mod) => mod.PositionTransactionsDialog),
  { ssr: false },
);
const AddMovementSheet = dynamic(
  () => import("@/components/add-transaction-dialog").then((mod) => mod.AddMovementSheet),
  { ssr: false },
);

type Holding = DashboardData["netWorth"]["holdings"][number];

// Positions ledger column template — desktop only; below md rows stack.
const POS_COLS =
  "grid-cols-[minmax(0,1.4fr)_84px_90px_104px_104px_116px_116px_120px_92px]";

const CLASS_COLOR: Record<string, string> = {
  EQUITY: "var(--chart-1)",
  ETF: "var(--chart-2)",
  CRYPTO: "var(--chart-4)",
};

/** Renders portfolio analysis and account snapshot tracking in one wealth workspace. */
export default function InvestmentsPage() {
  const t = useTranslations("investmentsPage");
  const tc = useTranslations("charts");
  const { tickerTypes } = useLocaleLabels();
  const searchParams = useSearchParams();
  const { data, isLoading } = useDashboard();
  const [period, setPeriod] = useState<string>("YTD");
  const [classFilter, setClassFilter] = useState<string>("ALL");
  // Track the open position by id (not a snapshot) so the dialog re-renders with
  // fresh query data after a rename / price edit / new movement.
  const [openPositionId, setOpenPositionId] = useState<string | null>(null);
  const [addPosition, setAddPosition] = useState<Holding | null>(null);

  const nw = data?.netWorth;
  const currency = nw?.baseCurrency ?? "EUR";
  const holdings = useMemo(() => nw?.holdings ?? [], [nw]);
  const openPosition = useMemo(
    () => holdings.find((h) => h.holdingId === openPositionId) ?? null,
    [holdings, openPositionId],
  );

  // Portfolio area series: real daily portfolio value (from the first buy),
  // computed server-side from price history. The period pill slices a date window.
  const history = useInvestmentHistory();
  const periodWindow = useMemo(() => {
    const points = history.data ?? [];
    const cutoff = periodCutoff(period);
    if (!cutoff) return points;
    const sliced = points.filter((p) => p.date >= cutoff);
    return sliced.length >= 2 ? sliced : points; // fall back if window predates first point
  }, [history.data, period]);
  const series = useMemo(
    () => periodWindow.map((p) => ({ date: p.date, totalValue: p.value, invested: p.invested })),
    [periodWindow],
  );

  // Header stats scoped to the selected window. Value is the current portfolio
  // value; the return is contribution-neutral (value/invested ratio, the same
  // method the benchmark uses) so new buys inside the window don't inflate it.
  const stats = useMemo(() => {
    const s = periodWindow[0];
    const e = periodWindow.at(-1);
    const value = e?.value ?? nw?.investments ?? 0;
    const invested = e?.invested ?? holdings.reduce((sum, h) => sum + h.cost, 0);
    if (!s || !e || periodWindow.length < 2 || s.invested <= 0 || s.value <= 0) {
      // Not enough history in the window — fall back to lifetime totals.
      const cost = holdings.reduce((sum, h) => sum + h.cost, 0);
      const gain = holdings.reduce((sum, h) => sum + h.gain, 0);
      return { value, invested: cost, gain, pct: cost > 0 ? (gain / cost) * 100 : 0 };
    }
    const pct = ((e.value / e.invested) / (s.value / s.invested) - 1) * 100;
    const gain = e.value - s.value - (e.invested - s.invested);
    return { value, invested, gain, pct };
  }, [periodWindow, nw, holdings]);

  // Allocation by position: one slice per holding (every ETF, every crypto, …).
  const investmentAllocation = useMemo(
    () => Object.fromEntries(holdings.filter((h) => h.value > 0).map((h) => [h.holdingId, h.value])),
    [holdings],
  );
  const allocationLabels = useMemo(
    () => Object.fromEntries(holdings.map((h) => [h.holdingId, h.name])),
    [holdings],
  );

  // Click a column to sort by it (numbers largest first, text A–Z), again to flip; default by weight.
  const [sort, setSort] = useState<{ key: PositionSortKey; desc: boolean }>({ key: "weight", desc: true });
  const sortBy = (key: PositionSortKey) =>
    setSort((current) =>
      current.key === key ? { key, desc: !current.desc } : { key, desc: key !== "name" && key !== "type" },
    );
  const filteredHoldings = useMemo(
    () =>
      sortPositions(classFilter === "ALL" ? holdings : holdings.filter((h) => h.type === classFilter), sort, tickerTypes),
    [classFilter, holdings, sort, tickerTypes],
  );
  const classLabel = (cls: string) => tickerTypes[cls as keyof typeof tickerTypes] ?? cls;
  const classes = [
    "ALL",
    ...[...new Set(holdings.map((h) => h.type))].sort((a, b) => compareText(classLabel(a), classLabel(b))),
  ];
  const totalValue = useMemo(() => holdings.reduce((s, h) => s + h.value, 0), [holdings]);

  if (searchParams.get("view") === "pension") {
    return (
      <div className="grid grid-cols-12 gap-3 md:gap-4">
        <PensionWorkbench />
      </div>
    );
  }
  if (searchParams.get("view") === "accounts") {
    return (
      <div className="grid grid-cols-12 gap-3 md:gap-4">
        <AccountsLedger currency={currency} />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-12 gap-3 md:gap-4">
      {/* Portfolio hero */}
      <Card className={cn("col-span-12 gap-0 p-4 animate-fu lg:col-span-8")}>
        <ChartHeader
          title={t("portfolioValue")}
          figure={isLoading ? "…" : <MoneyAmount value={stats.value} currency={currency} />}
          performance={
            stats.invested > 0 ? (
              <PeriodPerformance pct={stats.pct} amount={stats.gain} currency={currency} period={period} />
            ) : null
          }
          legend={[
            { label: t("invested"), swatch: "bg-muted-foreground", value: <MoneyAmount value={stats.invested} currency={currency} /> },
            {
              label: tc("return"),
              swatch: "bg-primary",
              value: <MoneyAmount value={stats.value - stats.invested} currency={currency} signed />,
            },
          ]}
        >
          <PeriodFilter value={period} onChange={setPeriod} />
        </ChartHeader>
        <div className="mt-3">
          {series.length >= 2 || history.isLoading ? (
            <NetWorthChart
              data={series}
              currency={currency}
              valueLabel={t("portfolioValue")}
              isLoading={history.isLoading}
            />
          ) : (
            <div className="flex h-[280px] items-center justify-center text-sm text-muted-foreground">
              {t("notEnoughHistory")}
            </div>
          )}
        </div>
      </Card>

      {/* Allocation by class — beside the chart */}
      <Card className={cn("col-span-12 gap-0 p-4 animate-fu lg:col-span-4")}>
        <p className="font-display text-base font-semibold">{t("allocation")}</p>
        <div className="mt-4">
          <AllocationChart
            allocation={investmentAllocation}
            labels={allocationLabels}
            currency={currency}
            isLoading={isLoading}
          />
        </div>
      </Card>

      {/* Row 2 — rebalancing + the 4 pillars */}
      <RebalanceCard holdings={holdings} currency={currency} className="col-span-12 lg:col-span-6" />
      <PillarsCard holdings={holdings} currency={currency} className="col-span-12 lg:col-span-6" />

      {/* Positions table */}
      <Card className={cn("col-span-12 gap-0 p-4 animate-fu")}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
          <p className="font-display text-base font-semibold">{t("positions")}</p>
          <div className="flex flex-wrap items-center gap-2">
            {classes.map((cls) => {
              const active = classFilter === cls;
              return (
                <button
                  key={cls}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setClassFilter(cls)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active
                      ? "bg-foreground text-background"
                      : "border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  {cls === "ALL" ? t("all") : classLabel(cls)}
                </button>
              );
            })}
          </div>
        </div>
        <div className="md:overflow-x-auto">
          <div className="md:min-w-[860px]">
            <div
              className={cn(
                "hidden items-center border-b px-2 py-3 text-xs font-semibold tracking-wider text-muted-foreground uppercase md:grid",
                POS_COLS,
              )}
            >
              {(
                [
                  ["name", t("asset")],
                  ["type", t("class")],
                  ["quantity", t("quantity")],
                  ["avgCost", t("averageCost")],
                  ["price", t("price")],
                  ["cost", t("invested")],
                  ["value", t("value")],
                  ["gain", t("profitLoss")],
                  ["weight", t("weight")],
                ] as const
              ).map(([key, label]) => {
                const active = sort.key === key;
                const Arrow = sort.desc ? ArrowDown : ArrowUp;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => sortBy(key)}
                    className={cn(
                      "flex items-center gap-1 uppercase transition-colors outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                      key !== "name" && key !== "type" && "justify-end",
                      active && "text-foreground",
                    )}
                  >
                    {label}
                    {active ? <Arrow className="size-3 shrink-0" aria-hidden /> : null}
                    {active ? <span className="sr-only">{t(sort.desc ? "sortedDescending" : "sortedAscending")}</span> : null}
                  </button>
                );
              })}
            </div>
            {isLoading ? (
              <div className="px-2 py-10 text-center text-sm text-muted-foreground">{t("loading")}</div>
            ) : filteredHoldings.length === 0 ? (
              <div className="px-2 py-12 text-center text-sm text-muted-foreground">
                {t("empty")}
              </div>
            ) : (
              filteredHoldings.map((h) => (
                <PositionRow
                  key={h.holdingId}
                  h={h}
                  currency={currency}
                  weight={totalValue > 0 ? (h.value / totalValue) * 100 : 0}
                  onClick={() => setOpenPositionId(h.holdingId)}
                />
              ))
            )}
          </div>
        </div>
      </Card>

      {openPosition ? (
        <PositionTransactionsDialog
          holding={openPosition}
          open={openPosition !== null}
          onOpenChange={(o) => {
            if (!o) setOpenPositionId(null);
          }}
          onAddMovement={() => {
            setAddPosition(openPosition);
            setOpenPositionId(null);
          }}
        />
      ) : null}

      {addPosition ? (
        <AddMovementSheet
          ticker={{
            tickerId: addPosition.tickerId,
            symbol: addPosition.symbol,
            name: addPosition.name,
            type: addPosition.type as SelectedTicker["type"],
            currency: addPosition.currency,
          }}
          open={addPosition !== null}
          onOpenChange={(o) => {
            if (!o) setAddPosition(null);
          }}
        />
      ) : null}
    </div>
  );
}

/** Renders one responsive holding row in the positions ledger. */
function PositionRow({
  h,
  currency,
  weight,
  onClick,
}: {
  h: Holding;
  currency: string;
  weight: number;
  onClick: () => void;
}) {
  const { tickerTypes } = useLocaleLabels();
  const tile = (
    <span
      className="flex size-8 shrink-0 items-center justify-center rounded-lg font-display text-xs font-semibold text-neutral-950"
      style={{ background: CLASS_COLOR[h.type] ?? "var(--chart-3)" }}
    >
      {h.symbol.slice(0, 2).toUpperCase()}
    </span>
  );
  return (
    <button
      type="button"
      onClick={onClick}
      className="block w-full border-b border-background text-left transition-colors last:border-b-0 hover:bg-muted/60"
    >
      {/* Desktop: full ledger grid */}
      <div className={cn("hidden items-center px-2 py-3.5 text-sm md:grid", POS_COLS)}>
        <span className="flex min-w-0 items-center gap-3">
          {tile}
          <span className="min-w-0">
            <Hint label={h.name}><span className="block truncate font-medium">{h.name}</span></Hint>
            <span className="block truncate text-xs text-muted-foreground">{h.symbol}</span>
          </span>
        </span>
        <span className="text-muted-foreground">{tickerTypes[h.type as keyof typeof tickerTypes] ?? h.type}</span>
        <span className="text-right font-mono text-xs text-muted-foreground tabular-nums">
          <PrivateNumber text={formatNumber(h.quantity, 4)} />
        </span>
        <span className="text-right font-mono text-xs text-muted-foreground tabular-nums">
          <MoneyAmount value={h.avgCost} currency={h.currency} />
        </span>
        <span className="text-right font-mono text-xs text-muted-foreground tabular-nums">
          <MoneyAmount value={h.price} currency={h.currency} />
        </span>
        <MoneyAmount
          value={h.cost}
          currency={currency}
          className="text-right font-mono text-muted-foreground"
        />
        <MoneyAmount value={h.value} currency={currency} className="text-right font-mono font-semibold" />
        <span className="text-right">
          <MoneyAmount
            value={h.gain}
            currency={currency}
            colored
            signed
            className="block font-mono text-sm font-semibold"
          />
          <span
            className={cn(
              "block font-mono text-xs tabular-nums",
              h.gainPct >= 0 ? "text-positive" : "text-negative-ink",
            )}
          >
            <PrivateNumber text={formatPercent(h.gainPct)} />
          </span>
        </span>
        <span className="pl-3">
          <span className="block text-right font-mono text-xs tabular-nums">{formatShare(weight, 1)}</span>
          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full animate-grow bg-foreground/70"
              style={{ width: `${Math.min(100, weight)}%` }}
            />
          </span>
        </span>
      </div>

      {/* Mobile: stacked — name + value on top, class/symbol + P/L beneath */}
      <div className="flex items-center gap-3 px-1 py-3 md:hidden">
        {tile}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-baseline justify-between gap-2">
            <Hint label={h.name}><span className="truncate text-sm font-medium">{h.name}</span></Hint>
            <MoneyAmount
              value={h.value}
              currency={currency}
              className="shrink-0 font-mono text-sm font-semibold"
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate">
              {tickerTypes[h.type as keyof typeof tickerTypes] ?? h.type} · {h.symbol} · {formatShare(weight, 1)}
            </span>
            <span
              className={cn(
                "shrink-0 font-mono tabular-nums",
                h.gainPct >= 0 ? "text-positive" : "text-negative-ink",
              )}
            >
              <PrivateNumber text={formatPercent(h.gainPct)} />
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}
