"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AllocationChart } from "@/components/charts/allocation-chart";
import { MoneyAmount } from "@/components/money-amount";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ChartMenu } from "@/components/chart-menu";
import {
  summarizeTransactionCategories,
  type TransactionCategoryRow,
} from "@/lib/transaction-period";

const INCOME_COLORS = ["#155e3b", "#1c7a4d", "#3d9668", "#69ad88", "#96c8ad", "#c0dfcf"];
const EXPENSE_COLORS = ["#8f3025", "#b94731", "#db5a3c", "var(--negative)", "#ee9b87", "#f4c1b5"];
type CategoryMode = "expenses" | "income";

/** Shows filtered totals and category composition for Activity. */
export function ActivityPeriodInsights({
  summary,
  rows,
  currency,
  periodLabel,
  isLoading,
}: {
  summary?: { income: number; expenses: number; net: number };
  rows: readonly TransactionCategoryRow[];
  currency: string;
  periodLabel: string;
  isLoading: boolean;
}) {
  const tr = useTranslations("transactionsPage");
  const [mode, setMode] = useState<CategoryMode>("expenses");
  const categories = summarizeTransactionCategories(rows, tr("uncategorized"));
  const metrics = [
    { label: tr("income"), value: summary?.income, color: "var(--positive)", signed: true },
    {
      label: tr("expenses"),
      value: summary ? -summary.expenses : undefined,
      color: "var(--negative)",
      signed: false,
    },
    {
      label: tr("net"),
      value: summary?.net,
      color: summary && summary.net < 0 ? "var(--negative)" : "var(--primary)",
      signed: true,
    },
  ];
  const showingExpenses = mode === "expenses";

  return (
    <div className="grid min-w-0 gap-5">
      <Card className="gap-0 border-0 bg-sidebar py-0 text-sidebar-accent-foreground ring-0">
        <CardHeader className="gap-0 border-b border-sidebar-border py-5">
          <CardTitle className="text-sidebar-accent-foreground">
            {tr("activityInsights")}
          </CardTitle>
          <CardDescription className="mt-1 text-xs text-sidebar-foreground">
            {periodLabel}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-3 divide-x divide-sidebar-border px-0 py-5">
          {metrics.map((metric) => (
            <div key={metric.label} className="min-w-0 px-3 sm:px-6">
              <div className="flex min-w-0 items-center gap-1.5 text-[10px] text-sidebar-foreground sm:text-xs">
                <span className="size-2 shrink-0 rounded-[3px]" style={{ background: metric.color }} />
                <span className="truncate">{metric.label}</span>
              </div>
              <p
                className="mt-2 truncate font-mono text-[clamp(0.85rem,4.4vw,1.5rem)] font-semibold tracking-tight tabular-nums"
                style={{ color: metric.color }}
              >
                {metric.value !== undefined ? (
                  <MoneyAmount
                    value={metric.value}
                    currency={currency}
                    signed={metric.signed}
                  />
                ) : isLoading ? (
                  "…"
                ) : (
                  "—"
                )}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      <CategoryInsightCard
        mode={mode}
        onModeChange={setMode}
        title={showingExpenses ? tr("expensesByCategory") : tr("incomeByCategory")}
        emptyText={showingExpenses ? tr("noExpensesForFilters") : tr("noIncomeForFilters")}
        allocation={showingExpenses ? categories.expenses : categories.income}
        labels={categories.labels}
        currency={currency}
        periodLabel={periodLabel}
        isLoading={isLoading}
        colors={showingExpenses ? EXPENSE_COLORS : INCOME_COLORS}
      />
    </div>
  );
}

function CategoryInsightCard({
  mode,
  onModeChange,
  title,
  emptyText,
  allocation,
  labels,
  currency,
  periodLabel,
  isLoading,
  colors,
}: {
  mode: CategoryMode;
  onModeChange: (mode: CategoryMode) => void;
  title: string;
  emptyText: string;
  allocation: Record<string, number>;
  labels: Record<string, string>;
  currency: string;
  periodLabel: string;
  isLoading: boolean;
  colors: readonly string[];
}) {
  const tf = useTranslations("filters");
  const tr = useTranslations("transactionsPage");

  return (
    <Card className="gap-0">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          <CardDescription className="mt-1">{periodLabel}</CardDescription>
        </div>
        <ChartMenu
          className="shrink-0"
          sections={[
            {
              label: tf("type"),
              value: mode,
              options: [
                { value: "expenses", label: tr("expenses") },
                { value: "income", label: tr("income") },
              ],
              onChange: (next) => onModeChange(next as typeof mode),
            },
          ]}
        />
      </CardHeader>
      <CardContent>
        <AllocationChart
          allocation={allocation}
          labels={labels}
          currency={currency}
          isLoading={isLoading}
          emptyText={emptyText}
          colors={colors}
          layout="responsive"
        />
      </CardContent>
    </Card>
  );
}
