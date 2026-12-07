"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeftRight, CalendarDays, CalendarRange, CircleAlert, Hash, Repeat, Search, Shapes } from "lucide-react";
import { toast } from "sonner";
import { ActivityPeriodInsights } from "@/components/activity-period-insights";
import { MoneyAmount } from "@/components/money-amount";
import { TransactionContentLayout } from "@/components/transaction-content-layout";
import { useFilterLabels } from "@/components/use-filter-labels";
import {
  Filters,
  createFilterQuery,
  createFilterRule,
  flattenFilterConditions,
  type FilterField,
  type FilterQuery,
} from "@/components/reui/filters/filters";
import { CategoryIcon } from "@/components/category-badge";
import { MovementNote } from "@/components/tag-input";
import { DayGroupedList } from "@/components/day-grouped-list";
import { UpcomingMovement } from "@/components/cashflow/upcoming-movement";
import { RecurringList } from "@/components/recurring-list";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { DatePicker } from "@/components/date-picker";
import { useSettings } from "@/hooks/use-settings";
import {
  useExpenses,
  useCompleteExpenses,
  useExpenseSummary,
  useExpenseTags,
  useTransaction,
  type Transaction,
  type TransactionFilters,
} from "@/hooks/use-expenses";
import {
  useInvestmentTransactions,
  type InvestmentTransaction,
} from "@/hooks/use-investments";
import { useCategories } from "@/hooks/use-categories";
import { formatDate, formatMoney, formatMonthYear } from "@/lib/format";
import { useLocaleLabels } from "@/hooks/use-locale-labels";
import {
  CUSTOM_TRANSACTION_PERIOD,
  resolveTransactionRange,
  shouldShowTransactionInsights,
} from "@/lib/transaction-period";
import { cn, compareText } from "@/lib/utils";
import { Hint } from "@/components/hint";

const TransactionDetailDialog = dynamic(
  () => import("@/components/transaction-detail-dialog").then((mod) => mod.TransactionDetailDialog),
  { ssr: false },
);
const InvestmentTxDialog = dynamic(
  () => import("@/components/investment-tx-dialog").then((mod) => mod.InvestmentTxDialog),
  { ssr: false },
);

// Keep the initial list useful without making the page unwieldy. "Load more"
// reveals another page.
const PAGE_DESKTOP = 20;
const PAGE_MOBILE = 10;

// The "Investments" filter is shown for parity with the design; investment
// movements (buy/sell) are not yet recorded as transactions, so it yields none.
type Filter = "ALL" | "INCOME" | "EXPENSE" | "INVESTMENT";

/** Formats a local calendar day for date-only API filters. */
function localISO(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

/** Renders the transaction activity page with filters, search, and detail dialogs. */
export default function TransactionsPage() {
  const tr = useTranslations("transactionsPage");
  const tf = useTranslations("filters");
  const { investmentSides } = useLocaleLabels();
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [filterQuery, setFilterQuery] = useState<FilterQuery>(() => createFilterQuery());

  // Every filter lives in the ReUI bar; each attribute takes one value ("is").
  const conditions = flattenFilterConditions(filterQuery);
  const pick = (field: string) =>
    conditions.find((c) => c.field === field && c.values.length)?.values[0] as string | undefined;
  const filter = (pick("type") as Filter | undefined) ?? "ALL";
  const period = pick("period") ?? "all";
  const categoryId = pick("category");
  const tagFilter = pick("tag");
  const query = pick("search") ?? "";
  /** Drops the rules on these attributes, keeping the rest of the bar. */
  const withoutFields = (q: FilterQuery, fields: string[]): FilterQuery => ({
    ...q,
    rules: q.rules.filter((r) => r.type !== "rule" || !fields.includes(r.path[0])),
  });
  const [pageSize, setPageSize] = useState(PAGE_DESKTOP);
  const [limit, setLimit] = useState(PAGE_DESKTOP);
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkedTransactionId = searchParams.get("transaction") ?? "";
  const linkedTransaction = useTransaction(linkedTransactionId, !!linkedTransactionId);

  // Track viewport to size the page (lg breakpoint = 1024px); reset the visible
  // window when it changes.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => {
      const size = mq.matches ? PAGE_DESKTOP : PAGE_MOBILE;
      setPageSize(size);
      setLimit(size);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);
  const [invTx, setInvTx] = useState<InvestmentTransaction | null>(null);

  const settings = useSettings();
  const currency = settings.data?.baseCurrency ?? "EUR";

  const today = localISO(new Date());

  const range = resolveTransactionRange(period, today, customFrom, customTo);
  // A custom range reads as its dates ("1 nov 2026 – 30 nov 2026") once both ends are set.
  const periodLabel =
    period === "all"
      ? tr("allTime")
      : period === CUSTOM_TRANSACTION_PERIOD
        ? range.from && range.to
          ? `${formatDate(range.from)} – ${formatDate(range.to)}`
          : tr("customRange")
        : formatMonthYear(`${period}-01T00:00:00`);

  const categoryKind = filter === "INCOME" || filter === "EXPENSE" ? filter : undefined;
  const categories = useCategories(categoryKind, filter !== "INVESTMENT");

  // A tag search (query starting with "#") fetches the full set for the selected
  // period, so every tagged movement in that period shows (not just the page).
  const tagActive = !!tagFilter || query.trim().startsWith("#");

  const filters: TransactionFilters = {
    search: tagFilter ? `#${tagFilter}` : query.trim() || undefined,
    direction: categoryKind,
    from: range.from,
    to: range.to,
    categoryId,
  };

  const insightsActive =
    filter !== "INVESTMENT" && shouldShowTransactionInsights(period, tagActive);
  const completeResults = insightsActive;
  const paginatedTransactions = useExpenses({ ...filters, limit }, !completeResults);
  const completeTransactions = useCompleteExpenses(filters, completeResults);
  const periodSummary = useExpenseSummary(filters, insightsActive);
  const data = completeResults ? completeTransactions.data : paginatedTransactions.data;
  const isLoading = completeResults
    ? completeTransactions.isLoading
    : paginatedTransactions.isLoading;

  // Distinct tags within the selected period (most recent first) for the quick
  // filter — so changing the period only surfaces tags from that period.
  const tagSource = useExpenseTags({ from: range.from, to: range.to });
  const allTags = tagSource.data?.tags ?? [];

  /** Shows every movement with this tag in the selected period, income and expenses alike. */
  function applyTag(tag: string) {
    setFilterQuery((q) => {
      const kept = withoutFields(q, ["type", "category", "tag", "search"]);
      return {
        ...kept,
        rules: [
          ...kept.rules,
          createFilterRule({ id: `tag-${tag.toLowerCase()}`, path: ["tag"], operator: "is", value: tag.toLowerCase() }),
        ],
      };
    });
    setLimit(pageSize);
  }

  const { labels: filterLabels, operatorLabels } = useFilterLabels();
  const isOperator = [{ value: "is", label: operatorLabels.is }];
  const monthOptions = Array.from({ length: 60 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return { value, label: formatMonthYear(`${value}-01T00:00:00`) };
  });
  const typeField: FilterField = {
    id: "type",
    label: tf("type"),
    icon: <ArrowLeftRight />,
    type: "select",
    searchable: false,
    operators: isOperator,
    options: [
      { value: "INCOME", label: tr("income") },
      { value: "EXPENSE", label: tr("expense") },
      { value: "INVESTMENT", label: tr("investments") },
    ],
  };
  const searchField: FilterField = {
    id: "search",
    label: tf("search"),
    icon: <Search />,
    type: "text",
    operators: [{ value: "contains", label: operatorLabels.contains }],
  };
  // Investment movements only support the type switch and the text search.
  const filterFields: FilterField[] = filter === "INVESTMENT" ? [typeField, searchField] : [
    typeField,
    searchField,
    {
      id: "period",
      label: tf("period"),
      icon: <CalendarDays />,
      type: "select",
      operators: isOperator,
      options: [{ value: CUSTOM_TRANSACTION_PERIOD, label: tr("customRange"), icon: <CalendarRange /> }, ...monthOptions],
      // Wide enough for "Intervallo personalizzato" without truncation.
      className: "w-60",
    },
    {
      id: "category",
      label: tf("category"),
      icon: <Shapes />,
      type: "select",
      operators: isOperator,
      options: (categories.data ?? [])
        .slice()
        .sort((a, b) => compareText(a.name, b.name))
        .map((c) => ({ value: c.id, label: c.name })),
    },
    {
      id: "tag",
      label: tf("tag"),
      icon: <Hash />,
      type: "select",
      operators: isOperator,
      options: allTags.map((tag) => ({ value: tag.toLowerCase(), label: `#${tag}` })),
    },
  ];

  const investments = useInvestmentTransactions(
    { limit },
    { enabled: filter === "INVESTMENT" },
  );

  const rows = useMemo(() => {
    if (filter === "INVESTMENT") return [];
    return data ?? [];
  }, [data, filter]);

  const investmentRows = useMemo(() => {
    if (filter !== "INVESTMENT") return [];
    const q = query.trim().toLowerCase();
    const list = investments.data ?? [];
    if (!q) return list;
    return list.filter(
      (t) =>
        (t.ticker?.symbol ?? "").toLowerCase().includes(q) ||
        (t.ticker?.name ?? "").toLowerCase().includes(q),
    );
  }, [investments.data, query, filter]);

  // While the longer page loads the rows are the previous page's: keep the button (disabled).
  const hasMore =
    !completeResults &&
    filter !== "INVESTMENT" &&
    !!data &&
    (paginatedTransactions.isPlaceholderData || data.length === limit);
  // Keep the open detail dialogs bound to LIVE query data (looked up by id) rather
  // than the snapshot captured on click, so an inline edit (date, amount, …)
  // reflects immediately without closing and reopening the popup. Falls back to
  // the snapshot for a row not in the current page (e.g. an upcoming movement).
  const liveDetailTx = useMemo(
    () => (detailTx ? ((data ?? []).find((t) => t.id === detailTx.id) ?? detailTx) : null),
    [data, detailTx],
  );
  const activeDetailTx = linkedTransaction.data ?? liveDetailTx;
  const liveInvTx = useMemo(
    () => (invTx ? ((investments.data ?? []).find((t) => t.id === invTx.id) ?? invTx) : null),
    [investments.data, invTx],
  );

  return (
    <div className="flex min-w-0 flex-col gap-5 animate-fu">
      {/* Toolbar: one ReUI filter bar for type, period, category and tag. */}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Filters
          className="min-w-0"
          fields={filterFields}
          query={filterQuery}
          onQueryChange={(next) => {
            const type = flattenFilterConditions(next).find((c) => c.field === "type")?.values[0];
            setFilterQuery(type === "INVESTMENT" ? withoutFields(next, ["period", "category", "tag"]) : next);
            setLimit(pageSize);
          }}
          // The API filters on one value per attribute and cannot negate.
          onBeforeQueryChange={(_next, details) =>
            details.reason !== "negate" && details.reason !== "duplicate"
          }
          labels={{ ...filterLabels, clear: tf("clearAll") }}
          operatorLabels={operatorLabels}
          size="sm"
          showClear
        />
        {period === CUSTOM_TRANSACTION_PERIOD ? (
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
            <DatePicker
              className="flex-1 sm:w-44 sm:flex-none"
              prefix={tf("from")}
              value={customFrom}
              max={today}
              aria-label={tr("fromDate")}
              onChange={(value) => {
                const nextFrom = value > today ? today : value;
                setCustomFrom(nextFrom);
                if (customTo && nextFrom > customTo) setCustomTo(nextFrom);
                setLimit(pageSize);
              }}
            />
            <DatePicker
              className="flex-1 sm:w-44 sm:flex-none"
              prefix={tf("to")}
              value={customTo}
              min={customFrom || undefined}
              max={today}
              aria-label={tr("toDate")}
              onChange={(value) => {
                const nextTo = value > today ? today : value;
                setCustomTo(nextTo);
                if (customFrom && nextTo < customFrom) setCustomFrom(nextTo);
                setLimit(pageSize);
              }}
            />
          </div>
        ) : null}
      </div>

      <TransactionContentLayout
        summaryLabel={tr("activityInsights")}
        summary={
          insightsActive ? (
            <ActivityPeriodInsights
              summary={periodSummary.data}
              rows={rows}
              currency={currency}
              periodLabel={periodLabel}
              isLoading={periodSummary.isLoading || isLoading}
            />
          ) : null
        }
        sidebar={
          <div className="flex flex-col gap-5">
            <UpcomingMovement currency={currency} onTransactionClick={setDetailTx} />
            <RecurringList currency={currency} />
          </div>
        }
        movements={
          <div className="flex flex-col gap-5">
            {/* Day-grouped movements card */}
            <div className="overflow-hidden rounded-[var(--card-radius)] border bg-card px-4 pt-3 pb-1 shadow-card">
              {filter === "INVESTMENT" ? (
                investments.isLoading ? (
                  <div className="py-10 text-center text-sm text-muted-foreground">{tr("loading")}</div>
                ) : investmentRows.length === 0 ? (
                  <div className="py-12 text-center text-sm text-muted-foreground">
                    {tr("noInvestments")}
                  </div>
                ) : (
                  <DayGroupedList
                    items={investmentRows}
                    getKey={(t) => t.id}
                    getDate={(t) => t.date}
                    onItemClick={setInvTx}
                    renderItem={(t) => {
                      const gross = t.quantity * t.price;
                      const signed = t.side === "BUY" ? -(gross + t.fee) : gross - t.fee;
                      return (
                        <>
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent font-display text-xs font-semibold text-accent-foreground">
                            {(t.ticker?.symbol ?? "?").slice(0, 2).toUpperCase()}
                          </span>
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate font-medium">
                              {investmentSides[t.side]} {t.ticker?.symbol ?? ""}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">
                              {t.ticker?.name ?? tr("investment")}
                            </span>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 font-mono font-semibold tabular-nums",
                              signed >= 0 ? "text-positive" : "text-negative-ink",
                            )}
                          >
                            {signed >= 0 ? "+" : ""}
                            {formatMoney(signed, t.ticker?.currency ?? currency)}
                          </span>
                        </>
                      );
                    }}
                  />
                )
              ) : isLoading ? (
                <div className="py-10 text-center text-sm text-muted-foreground">{tr("loading")}</div>
              ) : rows.length === 0 ? (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  {tr("noTransactions")}
                </div>
              ) : (
                <DayGroupedList
                  items={rows}
                  getKey={(t) => t.id}
                  getDate={(t) => t.date}
                  renderItem={(t) => (
                    <>
                      <CategoryIcon
                        name={t.category?.name}
                        emoji={t.category?.emoji}
                        className="size-9 rounded-full text-lg"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex items-center gap-1.5 truncate font-medium capitalize">
                          <button
                            type="button"
                            aria-describedby={[`amount-${t.id}`, t.note && `note-${t.id}`].filter(Boolean).join(" ")}
                            onClick={() => setDetailTx(t)}
                            className="truncate text-left capitalize after:absolute after:inset-0 after:rounded-sm hover:after:bg-muted/20 focus-visible:after:outline-2 focus-visible:after:outline-ring"
                          >
                            {t.category?.name || tr("transaction")}
                          </button>
                          {!t.category ? (
                            <Hint label={tr("needsCategory")}>
                            <span
                              className="relative inline-flex shrink-0 cursor-help rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                              role="button"
                              aria-label={tr("needsCategory")}
                              tabIndex={0}
                              onClick={(event) => {
                                event.stopPropagation();
                                toast.warning(tr("categoryMissing"), {
                                  description: tr("categoryMissingHelp"),
                                });
                              }}
                              onKeyDown={(event) => {
                                if (event.key !== "Enter" && event.key !== " ") return;
                                event.preventDefault();
                                event.stopPropagation();
                                toast.warning(tr("categoryMissing"), {
                                  description: tr("categoryMissingHelp"),
                                });
                              }}
                            >
                              <CircleAlert className="size-3.5 text-negative-ink" aria-hidden="true" />
                            </span>
                            </Hint>
                          ) : null}
                          {t.recurringExpenseId ? (
                            <Repeat
                              className="size-3.5 shrink-0 text-muted-foreground"
                              aria-label={tr("recurring")}
                            />
                          ) : null}
                        </span>
                        <MovementNote id={`note-${t.id}`} note={t.note} onTagClick={applyTag} />
                      </div>
                      <span id={`amount-${t.id}`} className="shrink-0">
                        <MoneyAmount
                          value={t.direction === "EXPENSE" ? -t.amount : t.amount}
                          currency={currency}
                          colored
                          signed
                          className="font-semibold"
                        />
                      </span>
                    </>
                  )}
                />
              )}
            </div>

            {hasMore ? (
              <div className="flex justify-center">
                <Button
                  disabled={paginatedTransactions.isPlaceholderData}
                  onClick={() => setLimit((l) => l + pageSize)}
                >
                  {paginatedTransactions.isPlaceholderData ? (
                    <Spinner data-icon="inline-start" />
                  ) : null}
                  {tr("loadMore")}
                </Button>
              </div>
            ) : null}
          </div>
        }
      />

      {activeDetailTx ? (
        <TransactionDetailDialog
          transaction={activeDetailTx}
          open
          onOpenChange={(o) => {
            if (o) return;
            if (linkedTransactionId) {
              const params = new URLSearchParams(searchParams.toString());
              params.delete("transaction");
              params.delete("edit");
              router.replace(params.size ? `/transactions?${params}` : "/transactions", { scroll: false });
            } else {
              setDetailTx(null);
            }
          }}
          currency={currency}
          defaultEditing={!!linkedTransactionId && searchParams.get("edit") === "1"}
        />
      ) : null}

      {liveInvTx ? (
        <InvestmentTxDialog
          tx={liveInvTx}
          open
          onOpenChange={(o) => {
            if (!o) setInvTx(null);
          }}
        />
      ) : null}
    </div>
  );
}
