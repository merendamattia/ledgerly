"use client";

import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import type { AddMode } from "@/components/add-transaction-dialog";
import { NotificationCenter } from "@/components/notification-center";
import { PrivacyToggle } from "@/components/privacy-mode";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { Messages } from "@/i18n/config";
import { Hint } from "@/components/hint";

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
  "/analysis": { titleKey: "analysis", subtitleKey: "analysisSubtitle" },
  "/matrix": { titleKey: "matrices", subtitleKey: "matricesSubtitle" },
  "/imports": { titleKey: "imports", subtitleKey: "importsSubtitle" },
  "/mcp-logs": { titleKey: "mcpLogs", subtitleKey: "mcpLogsSubtitle" },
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
function addModeFor(pathname: string, view: string | null): AddMode | null {
  if (pathname.startsWith("/transactions")) return "full";
  if (pathname.startsWith("/cashflow")) return "cashflow";
  // Accounts and pension views carry their own add actions.
  if (pathname.startsWith("/investments") && !view) return "investment";
  return null;
}

const ADD_LABEL_KEY: Record<AddMode, keyof Messages["nav"]> = {
  full: "addTransaction",
  cashflow: "addExpense",
  investment: "addInvestment",
};

/**
 * Sticky page header: sidebar toggle, page title, the route's Add action and
 * the notifications bell at the far right. Filters live on the pages.
 */
export function AppHeader() {
  const nav = useTranslations("nav");
  const pageMeta = useTranslations("pageMeta");
  const common = useTranslations("common");
  const pathname = usePathname();
  const [addOpenFor, setAddOpenFor] = useState<string | null>(null);
  const meta = metaFor(pathname);
  const title = meta.titleKey ? nav(meta.titleKey) : common("appName");
  const addMode = addModeFor(pathname, useSearchParams().get("view"));

  return (
    <header className="sticky top-0 z-30 flex min-h-14 items-center gap-2 border-b bg-card/95 px-3 py-2 backdrop-blur supports-[backdrop-filter]:bg-card/85 sm:px-4 lg:px-6">
        <Hint label={nav("toggleSidebar")} side="bottom">
          <SidebarTrigger className="-ml-1" aria-label={nav("toggleSidebar")} />
        </Hint>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h1 className="truncate text-base leading-tight font-semibold tracking-tight">{title}</h1>
          <p className="hidden truncate text-xs text-muted-foreground sm:block">
            {pageMeta(meta.subtitleKey)}
          </p>
        </div>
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
        <PrivacyToggle />
        <NotificationCenter />
    </header>
  );
}
