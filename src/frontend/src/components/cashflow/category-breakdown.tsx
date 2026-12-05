"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChartMenu } from "@/components/chart-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  CategoryBars,
  CategoryBreakdownCard,
  type CategorySlice,
} from "@/components/category-breakdown";
import { MoneyAmount } from "@/components/money-amount";

type Mode = "expense" | "income";
const MAX_ROWS = 6;

/** Renders the cashflow category breakdown with expense/income switching. */
export function CategoryBreakdown({
  expenses,
  income,
  expenseTotal,
  incomeTotal,
  currency,
  periodLabel,
}: {
  expenses: CategorySlice[];
  income: CategorySlice[];
  expenseTotal: number;
  incomeTotal: number;
  currency: string;
  periodLabel: string;
}) {
  const t = useTranslations("cashflow");
  const tf = useTranslations("filters");
  const [mode, setMode] = useState<Mode>("expense");
  const isIncome = mode === "income";
  const items = isIncome ? income : expenses;
  const total = isIncome ? incomeTotal : expenseTotal;
  const title = isIncome ? t("whereFrom") : t("whereGoes");
  const totalLabel = isIncome ? t("totalIncome") : t("totalExpenses");
  const max = items.reduce((m, c) => Math.max(m, c.value), 0);

  const toggle = (
    <ChartMenu
      sections={[
        {
          label: tf("type"),
          value: mode,
          options: [
            { value: "expense", label: t("expenses") },
            { value: "income", label: t("income") },
          ],
          onChange: (next) => setMode(next as Mode),
        },
      ]}
    />
  );

  const action =
    items.length > MAX_ROWS ? (
      <Dialog>
        <DialogTrigger
          render={
            <button type="button" className="text-sm font-semibold text-positive">
              {t("viewAll")}
            </button>
          }
        />
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              <MoneyAmount value={total} currency={currency} /> {t("acrossCategories", { count: items.length })}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60dvh] overflow-y-auto pr-1">
            <CategoryBars items={items} currency={currency} max={max} />
          </div>
        </DialogContent>
      </Dialog>
    ) : null;

  return (
    <CategoryBreakdownCard
      title={title}
      subtitle={periodLabel}
      items={items}
      total={total}
      totalLabel={totalLabel}
      currency={currency}
      headerExtra={toggle}
      action={action}
      maxRows={MAX_ROWS}
      aggregateOther
      emptyText={t("noData")}
      className="h-full"
    />
  );
}
