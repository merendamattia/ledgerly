import { afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { AccountsLedger } from "@/components/accounts-ledger";
import { PrivacyModeProvider } from "@/components/privacy-mode";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Account, CashSnapshot } from "@/hooks/use-accounts";
import type { Debt, DebtSnapshot } from "@/hooks/use-debts";
import { getMessages } from "@/i18n/config";
import { setFormatLocale } from "@/lib/format";
import { queryKeys } from "@/lib/query-keys";

afterEach(() => setFormatLocale("en"));

test("the accounts and debts table shows when each record was edited after daily snapshots run", () => {
  const queryClient = new QueryClient();
  const common = { userId: "user", createdAt: "2026-11-01T12:00:00.000Z", currency: "EUR", note: null };
  const account: Account = {
    ...common,
    id: "cash",
    name: "Bank account",
    type: "LIQUIDITY",
    category: "LIQUIDITY",
    balance: 100,
    updatedAt: "2026-11-16T12:00:00.000Z",
  };
  const debt: Debt = {
    ...common,
    id: "debt",
    name: "Loan",
    type: "LOAN",
    amount: 50,
    updatedAt: "2026-11-30T12:00:00.000Z",
  };
  queryClient.setQueryData(queryKeys.accounts, [account]);
  queryClient.setQueryData(queryKeys.debts, [debt]);
  const dailySnapshot = { date: "2026-12-08T00:00:00.000Z", createdAt: "2026-12-08T02:00:00.000Z", note: null };
  queryClient.setQueryData<CashSnapshot[]>(queryKeys.cashSnapshots, [
    { ...dailySnapshot, id: "daily-cash", cashAccountId: account.id, balance: 100, cashAccount: account },
  ]);
  queryClient.setQueryData<DebtSnapshot[]>(queryKeys.debtSnapshots, [
    { ...dailySnapshot, id: "daily-debt", debtId: debt.id, amount: 50, debt },
  ]);

  setFormatLocale("it");
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="it" messages={getMessages("it")} timeZone="UTC">
      <QueryClientProvider client={queryClient}>
        <PrivacyModeProvider>
          <TooltipProvider>
            <AccountsLedger currency="EUR" />
          </TooltipProvider>
        </PrivacyModeProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

  expect(Array.from(html.matchAll(/<time dateTime="([^"]+)"/g), (match) => match[1])).toEqual([
    "2026-11-16T12:00:00.000Z",
    "2026-11-30T12:00:00.000Z",
  ]);
  expect(html).toContain("Ultima modifica");
  expect(html).toContain("16/11/2026");
  expect(html).toContain("16 nov &#x27;26");
  expect(html).toContain("30/11/2026");
  expect(html).toContain("30 nov &#x27;26");
});
