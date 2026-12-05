"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, Search } from "lucide-react";
import { useSearch } from "@/components/search-context";
import { useCashflowPeriod } from "@/components/cashflow/period-context";
import { PeriodPicker } from "@/components/cashflow/period-picker";
import { periodOptions, resolvePeriod } from "@/components/cashflow/periods";
import type { AddMode } from "@/components/add-transaction-dialog";
import { NotificationCenter } from "@/components/notification-center";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { Messages } from "@/i18n/config";

const AddTransactionDialog = dynamic(
  () => import("@/components/add-transaction-dialog").then((mod) => mod.AddTransactionDialog),
  { ssr: false },
);

type PageMeta = {
  titleKey?: keyof Messages["nav"];
  subtitleKey: keyof Messages["pageMeta"];
};

const PAGE_META: Record<string, PageMeta> = {
  "/": { titleKey: "overview", subtitleKey: "overviewSubtitle" },
  "/investments": { titleKey: "wealth", subtitleKey: "wealthSubtitle" },
  "/cashflow": { titleKey: "cashFlow", subtitleKey: "cashFlowSubtitle" },
  "/transactions": { titleKey: "activity", subtitleKey: "activitySubtitle" },
  "/accounts": { titleKey: "accounts", subtitleKey: "accountsSubtitle" },
  "/analysis": { titleKey: "analysis", subtitleKey: "analysisSubtitle" },
  "/matrix": { titleKey: "matrices", subtitleKey: "matricesSubtitle" },
  "/imports": { titleKey: "imports", subtitleKey: "importsSubtitle" },
  "/settings": { titleKey: "settings", subtitleKey: "settingsSubtitle" },
  "/database": { titleKey: "database", subtitleKey: "databaseSubtitle" },
  "/dev": { titleKey: "developerTools", subtitleKey: "developerToolsSubtitle" },
};

/** Returns the metadata for the current route. */
function metaFor(pathname: string): PageMeta {
  if (pathname === "/") return PAGE_META["/"];
  const route = Object.keys(PAGE_META).find(
    (candidate) => candidate !== "/" && pathname.startsWith(candidate),
  );
  return route ? PAGE_META[route] : { subtitleKey: "fallbackSubtitle" };
}

/** Resolves the contextual creation mode for the current route. */
function addModeFor(pathname: string): AddMode | null {
  if (pathname.startsWith("/transactions")) return "full";
  if (pathname.startsWith("/cashflow")) return "cashflow";
  if (pathname.startsWith("/investments")) return "investment";
  return null;
}

const ADD_LABEL_KEY: Record<AddMode, keyof Messages["nav"]> = {
  full: "addTransaction",
  cashflow: "addExpense",
  investment: "addInvestment",
};

/** Renders the cash-flow period selector backed by the shared provider. */
function CashflowPeriodControl({ className }: { className?: string }) {
  const t = useTranslations("cashflow");
  const { period, setPeriod } = useCashflowPeriod();
  const named = (value: string, fallback: string) =>
    value === "this-year" ? t("thisYear") : value === "12m" ? t("last12Months") : fallback;
  return (
    <PeriodPicker
      value={period}
      label={named(period, resolvePeriod(period).label)}
      options={periodOptions().map((option) => ({ ...option, label: named(option.value, option.label) }))}
      onChange={setPeriod}
      triggerClassName={className}
    />
  );
}

/** Portfolio · Accounts · Pension views of the Wealth page. */
function WealthViews() {
  const t = useTranslations("nav");
  const view = useSearchParams().get("view");
  const current = view === "accounts" || view === "pension" ? view : null;
  const views = [
    { view: null, label: t("portfolio") },
    { view: "accounts", label: t("accounts") },
    { view: "pension", label: t("pension") },
  ] as const;
  return (
    <nav aria-label={t("wealthViews")} className="grid grid-cols-3 gap-1">
      {views.map((entry) => (
        <Button
          key={entry.label}
          size="sm"
          nativeButton={false}
          variant={current === entry.view ? "secondary" : "ghost"}
          render={
            <Link
              href={entry.view ? `/investments?view=${entry.view}` : "/investments"}
              aria-current={current === entry.view ? "page" : undefined}
            />
          }
        >
          {entry.label}
        </Button>
      ))}
    </nav>
  );
}

/**
 * Sticky page header: sidebar toggle, page title and the route's own controls
 * (search on Activity, period on Cash flow, the contextual Add action). Phones
 * get those controls on a second row so nothing scrolls sideways.
 */
export function AppHeader() {
  const nav = useTranslations("nav");
  const pageMeta = useTranslations("pageMeta");
  const common = useTranslations("common");
  const pathname = usePathname();
  const { query, setQuery } = useSearch();
  const [addOpenFor, setAddOpenFor] = useState<string | null>(null);
  const meta = metaFor(pathname);
  const title = meta.titleKey ? nav(meta.titleKey) : common("appName");
  const showSearch = pathname.startsWith("/transactions");
  const showPeriod = pathname.startsWith("/cashflow");
  const showWealth = pathname.startsWith("/investments");
  const addMode = addModeFor(pathname);

  const search = (
    <InputGroup>
      <InputGroupAddon>
        <Search />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label={nav("searchTransactions")}
        placeholder={nav("searchTransactionsPlaceholder")}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
    </InputGroup>
  );

  return (
    <header className="sticky top-0 z-30 flex flex-col gap-2 border-b bg-background/95 px-3 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-4 lg:px-6">
      <div className="flex min-h-10 items-center gap-2">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-5" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h1 className="truncate text-base leading-tight font-semibold tracking-tight">{title}</h1>
          <p className="hidden truncate text-xs text-muted-foreground sm:block">
            {pageMeta(meta.subtitleKey)}
          </p>
        </div>
        {showWealth ? <div className="hidden w-80 lg:block"><WealthViews /></div> : null}
        {showSearch ? <div className="hidden w-64 md:block">{search}</div> : null}
        {showPeriod ? <div className="hidden sm:block"><CashflowPeriodControl /></div> : null}
        <NotificationCenter />
        {addMode ? (
          <>
            <Button aria-label={nav(ADD_LABEL_KEY[addMode])} onClick={() => setAddOpenFor(pathname)}>
              <Plus data-icon="inline-start" />
              <span className="hidden lg:inline">{nav(ADD_LABEL_KEY[addMode])}</span>
            </Button>
            {addOpenFor === pathname ? (
              <AddTransactionDialog
                mode={addMode}
                open
                onOpenChange={(open) => setAddOpenFor(open ? pathname : null)}
              />
            ) : null}
          </>
        ) : null}
      </div>
      {showSearch ? <div className="md:hidden">{search}</div> : null}
      {showPeriod ? <div className="sm:hidden"><CashflowPeriodControl className="w-full" /></div> : null}
      {showWealth ? (
        <div className="lg:hidden">
          <WealthViews />
        </div>
      ) : null}
    </header>
  );
}
