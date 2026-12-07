import { Card } from "@/components/ui/card";
import { PrivateNumber } from "@/components/private-number";
import { MoneyAmount } from "@/components/money-amount";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";

// Net result up top, the income / expense / investment split below. Dots carry
// the series color; figures use the AA text tokens.

/** Renders the cashflow spotlight card with net, income, expense, and savings rate. */
export function BalanceCard({
  subtitle,
  net,
  income,
  expense,
  investment,
  savingsRate,
  currency,
}: {
  subtitle: string;
  net: number;
  income: number;
  expense: number;
  investment: number;
  savingsRate: number;
  currency: string;
}) {
  const t = useTranslations("cashflow");
  return (
    <Card className="h-full gap-0 p-4 shadow-card ring-0">
      <span className="text-xs font-medium tracking-wide text-muted-foreground">{subtitle}</span>
      <div className="mt-1.5 flex items-baseline gap-3">
        <MoneyAmount value={net} currency={currency} colored className="text-3xl font-semibold tracking-tight" />
        <PrivateNumber
          text={`${savingsRate}%`}
          className={cn(
            "font-mono text-xl font-semibold",
            savingsRate < 0 && "text-negative-ink",
            savingsRate > 0 && "text-positive",
          )}
        />
      </div>

      {/* Where the income went, on one bar: spent, invested, kept. It takes the card's spare
          height, so the split below sits on the bottom edge level with the cards beside it. */}
      <div className="flex flex-1 flex-col justify-center py-4">
        <IncomeSplitBar income={income} expense={expense} investment={investment} />
      </div>

      <div className="grid grid-cols-3 gap-3 border-t border-border pt-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-2 rounded-[3px]" style={{ background: "var(--positive)" }} />
            {t("income")}
          </div>
          <div className="mt-1.5 font-mono text-base font-semibold tabular-nums xl:text-xl text-positive">
            <MoneyAmount value={income} currency={currency} signed />
          </div>
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-2 rounded-[3px]" style={{ background: "var(--negative)" }} />
            {t("expenses")}
          </div>
          <div className="mt-1.5 font-mono text-base font-semibold tabular-nums xl:text-xl text-negative-ink">
            −<MoneyAmount value={expense} currency={currency} />
          </div>
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-2 rounded-[3px]" style={{ background: "var(--accent-gold)" }} />
            {t("investments")}
          </div>
          <div className="mt-1.5 font-mono text-base font-semibold tabular-nums xl:text-xl">
            <MoneyAmount value={investment} currency={currency} signed />
          </div>
        </div>
      </div>
    </Card>
  );
}

/** One bar for the period's income: expenses, investments and what stayed as savings. */
function IncomeSplitBar({ income, expense, investment }: { income: number; expense: number; investment: number }) {
  const t = useTranslations("cashflow");
  const kept = Math.max(0, income - expense - investment);
  // Spending above income fills the bar with expenses rather than overflowing it.
  const total = Math.max(income, expense + investment + kept);
  if (total <= 0) return null;
  const parts = [
    { key: "expense", value: expense, color: "var(--negative)" },
    { key: "investment", value: investment, color: "var(--accent-gold)" },
    { key: "kept", value: kept, color: "var(--primary)" },
  ].filter((part) => part.value > 0);
  return (
    <div
      role="img"
      aria-label={t("incomeSplit", {
        expense: Math.round((expense / total) * 100),
        investment: Math.round((investment / total) * 100),
        kept: Math.round((kept / total) * 100),
      })}
      className="flex h-2 gap-0.5 overflow-hidden rounded-full"
    >
      {parts.map((part) => (
        <span
          key={part.key}
          className="h-full min-w-1 animate-grow rounded-full"
          style={{ flexGrow: part.value, flexBasis: 0, background: part.color }}
        />
      ))}
    </div>
  );
}
