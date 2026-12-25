"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { CalendarDays, CalendarFold, CalendarRange } from "lucide-react";
import { useTranslations } from "next-intl";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { CashFlowChart } from "@/components/charts/cashflow-chart";
import { BalanceCard } from "@/components/cashflow/balance-card";
import { ComparisonCard } from "@/components/cashflow/comparison-card";
import { AccumulatedCard } from "@/components/cashflow/accumulated-card";
import { CategoryBreakdown } from "@/components/cashflow/category-breakdown";
import { quartersSoFar, resolvePeriod, trailingRange, ytdRange, type Period } from "@/components/cashflow/periods";
import {
  accumulatedSavings,
  cashflowTotals,
  isInvestmentTx,
  monthBuckets,
  netSavings,
  savingsRate,
} from "@/components/cashflow/savings";
import { ChartMenu } from "@/components/chart-menu";
import { FilterChoice } from "@/components/filter-choice";
import { MonthPicker } from "@/components/month-picker";
import { useCashflowMatrix } from "@/hooks/use-cashflow-matrix";
import { useCompleteExpenses, type Transaction } from "@/hooks/use-expenses";
import { useSettings } from "@/hooks/use-settings";

function CashFlowLoading() {
  const t = useTranslations("cashflow");
  return <p className="py-12 text-center text-sm text-muted-foreground">{t("loading")}</p>;
}

const CashFlowSankey = dynamic(
  () => import("@/components/charts/cashflow-sankey").then((mod) => mod.CashFlowSankey),
  {
    ssr: false,
    loading: CashFlowLoading,
  },
);

/** Groups transactions of one direction by category, sorted from high to low. */
function byCategory(tx: Transaction[], dir: "INCOME" | "EXPENSE", fallback: string) {
  const map = new Map<string, number>();
  for (const t of tx) {
    if (t.direction !== dir) continue;
    const name = t.category?.name ?? fallback;
    map.set(name, (map.get(name) ?? 0) + t.amount);
  }
  return [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

/** `yyyy-mm` period value of the month holding `d`. */
const monthValue = (d: Date): Period => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` as Period;

/** Renders the cashflow analytics page for the selected period. */
export default function CashFlowPage() {
  const t = useTranslations("cashflow");
  const tf = useTranslations("filters");
  const [period, setPeriod] = useState<Period>(() => monthValue(new Date()));
  // The month the "Month" choice returns to: the last one picked, this month at first.
  const [month, setMonth] = useState<Period>(() => monthValue(new Date()));
  const isMonth = /^\d{4}-\d{2}$/.test(period);
  // Months with data start at the first transaction; the matrix already knows it.
  // ponytail: reuses the cash-flow matrix query, a /expenses/bounds endpoint if it ever weighs.
  const firstMonth = useCashflowMatrix().data?.months[0]?.slice(0, 7);
  // By kind, each with its own icon: one month (picked beside the chip), rolling ranges and
  // calendar years, then this year's quarters up to the current one.
  const periodChoices = [
    { value: "month" as const, label: t("month"), icon: <CalendarDays /> },
    { value: "12m" as const, label: t("last12Months"), icon: <CalendarRange /> },
    { value: "this-year" as const, label: t("thisYear"), icon: <CalendarRange /> },
    { value: "last-year" as const, label: t("lastYear"), icon: <CalendarRange /> },
    ...quartersSoFar().map((q) => ({ value: q, label: resolvePeriod(q).label, icon: <CalendarFold /> })),
  ];
  const settings = useSettings();
  const currency = settings.data?.baseCurrency ?? "EUR";

  const rp = useMemo(() => {
    const resolved = resolvePeriod(period);
    if (period === "this-year") return { ...resolved, label: t("thisYear") };
    if (period === "last-year") return { ...resolved, label: t("lastYear") };
    if (period === "12m") return { ...resolved, label: t("last12Months"), prevLabel: t("previous12Months") };
    return resolved;
  }, [period, t]);
  // Monthly trend window, chosen from the chart's own menu; 6 months by default.
  const [trendMonths, setTrendMonths] = useState(6);
  const trailing = useMemo(() => trailingRange(rp.to, trendMonths), [rp.to, trendMonths]);
  const ytd = useMemo(() => ytdRange(), []);

  const current = useCompleteExpenses({ from: rp.from, to: rp.to });
  const previous = useCompleteExpenses({ from: rp.prevFrom, to: rp.prevTo });
  const trend = useCompleteExpenses({ from: trailing.from, to: trailing.to });
  const accumulated = useCompleteExpenses({ from: ytd.from, to: ytd.to });

  const tx = useMemo(() => current.data ?? [], [current.data]);
  const prevTx = useMemo(() => previous.data ?? [], [previous.data]);
  const spendTx = useMemo(() => tx.filter((t) => !isInvestmentTx(t)), [tx]);
  const totals = useMemo(() => cashflowTotals(tx), [tx]);
  const prevTotals = useMemo(() => cashflowTotals(prevTx), [prevTx]);
  const { income, expense, investment } = totals;

  const expenseCats = useMemo(() => byCategory(spendTx, "EXPENSE", t("uncategorized")), [spendTx, t]);
  const incomeCats = useMemo(() => byCategory(tx, "INCOME", t("otherIncome")), [tx, t]);

  const trendSeries = useMemo(() => monthBuckets(trend.data ?? []), [trend.data]);

  // The card is always year-to-date, so "this month" is the calendar month, not the picked period.
  const ytdData = useMemo(
    () => accumulatedSavings(accumulated.data ?? [], ytd.to.slice(0, 7)),
    [accumulated.data, ytd.to],
  );

  return (
    <div className="flex flex-col gap-3 animate-fu md:gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <FilterChoice
          id="period"
          label={tf("period")}
          icon={<CalendarDays />}
          value={isMonth ? "month" : period}
          onValueChange={(next) => setPeriod(next === "month" ? month : next)}
          options={periodChoices}
        />
        {isMonth ? (
          <MonthPicker
            value={period}
            min={firstMonth}
            max={monthValue(new Date())}
            onChange={(next) => {
              setMonth(next as Period);
              setPeriod(next as Period);
            }}
          />
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-3 md:gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <BalanceCard
            subtitle={t("netSavingsPeriod", { period: rp.label })}
            net={netSavings(totals)}
            income={income}
            expense={expense}
            investment={investment}
            savingsRate={savingsRate(totals)}
            currency={currency}
          />
        </div>
        <div className="lg:col-span-4">
          <ComparisonCard
            prevLabel={t("versus", { period: rp.prevLabel })}
            currency={currency}
            rows={[
              { label: t("income"), prev: prevTotals.income, curr: income, goodWhenUp: true },
              { label: t("expenses"), prev: prevTotals.expense, curr: expense, goodWhenUp: false },
              {
                label: t("netSavings"),
                prev: netSavings(prevTotals),
                curr: netSavings(totals),
                goodWhenUp: true,
              },
            ]}
          />
        </div>
        <div className="lg:col-span-3">
          <AccumulatedCard
            total={ytdData.total}
            monthDelta={ytdData.monthDelta}
            series={ytdData.series}
            currency={currency}
          />
        </div>

        {/* Flex chart: the row height is driven by the breakdown card on the
            right; the chart is absolutely positioned so it fills that height
            instead of leaving whitespace below. */}
        <Card className="flex flex-col gap-0 p-4 lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between gap-2 px-0">
            <CardTitle className="font-display font-semibold">{t("monthlyTrend")}</CardTitle>
            <ChartMenu
              sections={[
                {
                  label: tf("period"),
                  value: String(trendMonths),
                  options: [6, 12, 18, 24].map((count) => ({
                    value: String(count),
                    label: t("lastMonths", { count }),
                  })),
                  onChange: (next) => setTrendMonths(Number(next)),
                },
              ]}
            />
          </CardHeader>
          {trendSeries.length === 0 && !trend.isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("noData")}</p>
          ) : (
            <div className="relative mt-3 min-h-[200px] flex-1 sm:min-h-[240px]">
              <div className="absolute inset-0">
                <CashFlowChart
                  data={trendSeries}
                  currency={currency}
                  className="aspect-auto h-full w-full"
                  isLoading={trend.isLoading}
                />
              </div>
            </div>
          )}
        </Card>

        <div className="lg:col-span-5">
          <CategoryBreakdown
            expenses={expenseCats}
            income={incomeCats}
            expenseTotal={expense}
            incomeTotal={income}
            currency={currency}
            periodLabel={rp.label}
          />
        </div>

        <Card className="gap-0 overflow-hidden p-4 lg:col-span-12">
          <CardHeader className="flex flex-col gap-2 px-0 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex items-center gap-2.5">
                <CardTitle className="font-display font-semibold">{t("title")}</CardTitle>
                <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">
                  {rp.label}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("description")}
              </p>
            </div>
          </CardHeader>
          <div className="mt-4">
            <CashFlowSankey
              income={income}
              expense={expense}
              investments={investment > 0 ? [{ label: t("investments"), value: investment }] : []}
              sources={incomeCats.map((c) => ({ label: c.name, value: c.value }))}
              expenses={expenseCats.map((c) => ({ label: c.name, value: c.value }))}
              currency={currency}
              isLoading={current.isLoading}
              fileName={`ledgerly-cash-flow-${rp.from}_${rp.to}`}
            />
          </div>
        </Card>
      </div>
    </div>
  );
}
