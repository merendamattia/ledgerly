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

test("the accounts and debts table shows the last edit and amount change after daily snapshots run", () => {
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
  const credit: Account = { ...account, id: "credit", name: "Credit", category: "CREDIT" };
  queryClient.setQueryData(queryKeys.accounts, [account, credit]);
  queryClient.setQueryData(queryKeys.debts, [debt]);
  const dailySnapshot = { date: "2026-12-08T00:00:00.000Z", createdAt: "2026-12-08T02:00:00.000Z", note: null };
  queryClient.setQueryData<CashSnapshot[]>(queryKeys.cashSnapshots, [
    { ...dailySnapshot, id: "cash-opening", date: "2026-11-01T00:00:00.000Z", cashAccountId: account.id, balance: 100, cashAccount: account },
    { ...dailySnapshot, id: "cash-older-edit", date: "2026-11-03T00:00:00.000Z", cashAccountId: account.id, balance: 150, cashAccount: account },
    { ...dailySnapshot, id: "cash-before-edit", date: "2026-11-15T00:00:00.000Z", cashAccountId: account.id, balance: 75, cashAccount: account },
    { ...dailySnapshot, id: "cash-edit", date: "2026-11-16T00:00:00.000Z", cashAccountId: account.id, balance: 100, cashAccount: account },
    { ...dailySnapshot, id: "daily-cash", date: "2026-12-07T00:00:00.000Z", cashAccountId: account.id, balance: 100, cashAccount: account },
    // A forward-dated snapshot became eligible, but the cached account balance has yet to change.
    { ...dailySnapshot, id: "cash-pending", cashAccountId: account.id, balance: 60, cashAccount: account },
    { ...dailySnapshot, id: "credit-opening", date: "2026-11-16T00:00:00.000Z", cashAccountId: credit.id, balance: 100, cashAccount: credit },
    { ...dailySnapshot, id: "daily-credit", cashAccountId: credit.id, balance: 100, cashAccount: credit },
  ]);
  queryClient.setQueryData<DebtSnapshot[]>(queryKeys.debtSnapshots, [
    { ...dailySnapshot, id: "debt-before-edit", date: "2026-11-29T00:00:00.000Z", debtId: debt.id, amount: 40, debt },
    { ...dailySnapshot, id: "debt-edit", date: "2026-11-30T00:00:00.000Z", debtId: debt.id, amount: 50, debt },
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
    "2026-11-16T12:00:00.000Z",
    "2026-11-30T12:00:00.000Z",
  ]);
  expect(html).toContain("Ultima modifica");
  expect(html).toContain("16/11/2026");
  expect(html).toContain("16 nov &#x27;26");
  expect(html).toContain("30/11/2026");
  expect(html).toContain("30 nov &#x27;26");

  // The server masks amounts until privacy preferences load. Check the displayed direction and absence.
  const rowsWithDates = [...html.matchAll(/<tr\b[^>]*>.*?<\/tr>/g)]
    .map(([row]) => row)
    .filter((row) => row.includes("<time"));
  const changeCells = rowsWithDates.map((row) => [...row.matchAll(/<td\b[^>]*>(.*?)<\/td>/g)][2]?.[1]);
  expect(changeCells[0]).toContain("text-positive");
  expect(changeCells[1]).toContain("—");
  expect(changeCells[2]).toContain("text-negative-ink");
  expect(html).toContain("Ultima variazione");
});
