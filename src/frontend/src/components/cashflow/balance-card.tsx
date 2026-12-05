import { Card } from "@/components/ui/card";
import { PrivateNumber } from "@/components/private-number";
import { MoneyAmount } from "@/components/money-amount";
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
        <span className="font-mono text-3xl font-semibold tracking-tight tabular-nums text-primary">
          <MoneyAmount value={net} currency={currency} />
        </span>
        <span className="font-mono text-xl font-semibold tabular-nums text-primary">
          <PrivateNumber text={`${savingsRate}%`} />
        </span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-3">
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
