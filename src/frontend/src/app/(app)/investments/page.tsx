"use client";

import { useState } from "react";
import type { PortfolioFilters } from "./portfolio";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { useSettings } from "@/hooks/use-settings";

const loading = () => <Skeleton className="col-span-12 h-[420px] rounded-2xl" />;
const Portfolio = dynamic(() => import("./portfolio"), { loading });
const AccountsLedger = dynamic(() => import("@/components/accounts-ledger").then((m) => m.AccountsLedger), { loading });
const PensionWorkbench = dynamic(() => import("@/components/pension-workbench").then((m) => m.PensionWorkbench), { loading });

/** Mount only the active view so the other ledgers never fetch portfolio history. */
export default function InvestmentsPage() {
  const view = useSearchParams().get("view");
  const settings = useSettings(view === "accounts");
  // Keep the selection across sidebar switches without keeping queries mounted.
  const [filters, setFilters] = useState<PortfolioFilters>({
    period: "YTD",
    classFilter: "ALL",
    sort: { key: "weight", desc: true },
  });
  if (view !== "accounts" && view !== "pension") {
    return <Portfolio filters={filters} onChange={setFilters} />;
  }

  return (
    <div className="grid grid-cols-12 gap-3 md:gap-4">
      {view === "accounts" ? (
        <AccountsLedger currency={settings.data?.baseCurrency ?? "EUR"} />
      ) : (
        <PensionWorkbench />
      )}
    </div>
  );
}
