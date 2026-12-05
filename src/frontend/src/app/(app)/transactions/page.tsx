"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { CircleAlert, Hash, Repeat, Shapes, X } from "lucide-react";
import { toast } from "sonner";
import { MonthYearPicker } from "@/components/month-year-picker";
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
import { TagChips } from "@/components/tag-input";
import { DayGroupedList } from "@/components/day-grouped-list";
import { UpcomingMovement } from "@/components/cashflow/upcoming-movement";
import { RecurringList } from "@/components/recurring-list";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { useSearch } from "@/components/search-context";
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
import { formatMoney, formatMonthYear } from "@/lib/format";
import { useLocaleLabels } from "@/hooks/use-locale-labels";
import {
  CUSTOM_TRANSACTION_PERIOD,
  resolveTransactionRange,
  shouldShowTransactionInsights,
} from "@/lib/transaction-period";
import { cn, compareText } from "@/lib/utils";
import { Segmented } from "@/components/segmented";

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
  const filtersList: { value: Filter; label: string }[] = [
    { value: "ALL", label: tr("all") },
    { value: "INCOME", label: tr("income") },
    { value: "EXPENSE", label: tr("expense") },
    { value: "INVESTMENT", label: tr("investments") },
  ];
  const periodOptions = [
    { value: "all", label: tr("allTime") },
    { value: CUSTOM_TRANSACTION_PERIOD, label: tr("customRange") },
  ];
  const [filter, setFilter] = useState<Filter>("ALL");
  const [period, setPeriod] = useState<string>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [filterQuery, setFilterQuery] = useState<FilterQuery>(() => createFilterQuery());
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

  const { query, setQuery } = useSearch();
  const settings = useSettings();
  const currency = settings.data?.baseCurrency ?? "EUR";

  const periodLabel =
    periodOptions.find((option) => option.value === period)?.label ??
    formatMonthYear(`${period}-01T00:00:00`);
  const today = localISO(new Date());

  const range = useMemo(
    () => resolveTransactionRange(period, today, customFrom, customTo),
    [customFrom, customTo, period, today],
  );

  const categoryKind = filter === "INCOME" || filter === "EXPENSE" ? filter : undefined;
  const categories = useCategories(categoryKind, filter !== "INVESTMENT");

  // Category and tag live in the ReUI filter bar; each takes one value ("is").
  const conditions = flattenFilterConditions(filterQuery);
  const pick = (field: string) =>
    conditions.find((c) => c.field === field && c.values.length)?.values[0] as string | undefined;
  const categoryId = pick("category");
  const tagFilter = pick("tag");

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
    setFilter("ALL");
    setQuery("");
    setFilterQuery(
      createFilterQuery([
        createFilterRule({ id: `tag-${tag.toLowerCase()}`, path: ["tag"], operator: "is", value: tag.toLowerCase() }),
      ]),
    );
    setLimit(pageSize);
  }

  const { labels: filterLabels, operatorLabels } = useFilterLabels();
  const isOperator = [{ value: "is", label: operatorLabels.is }];
  const filterFields: FilterField[] = [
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

  const hasMore = !completeResults && filter !== "INVESTMENT" && !!data && data.length === limit;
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
      {/* Toolbar: type and period scope the list, the chip bar narrows it. */}
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <Segmented
            label={tr("typeFilter")}
            value={filter}
            onValueChange={(next) => {
              setFilter(next);
              setLimit(pageSize);
            }}
            options={filtersList}
          />
          {filter !== "INVESTMENT" ? (
            <Filters
              className="min-w-0 sm:flex-1"
              fields={filterFields}
              query={filterQuery}
              onQueryChange={(next) => {
                setFilterQuery(next);
                setLimit(pageSize);
              }}
              // The API filters on one value per attribute and cannot negate.
              onBeforeQueryChange={(_next, details) =>
                details.reason !== "negate" && details.reason !== "duplicate"
              }
              labels={filterLabels}
              operatorLabels={operatorLabels}
              size="sm"
              showClear
            />
          ) : null}
          <div className="flex min-w-0 flex-col gap-2 sm:ml-auto sm:flex-row sm:items-center">
            {period === CUSTOM_TRANSACTION_PERIOD ? (
              <div className="flex min-w-0 items-center gap-2">
                <InputGroup className="min-w-0 flex-1 sm:w-44 sm:flex-none">
                  <InputGroupAddon>
                    <InputGroupText>{tf("from")}</InputGroupText>
                  </InputGroupAddon>
                  <InputGroupInput
                    type="date"
                    value={customFrom}
                    max={today}
                    aria-label={tr("fromDate")}
                    onChange={(event) => {
                      const nextFrom = event.target.value > today ? today : event.target.value;
                      setCustomFrom(nextFrom);
                      if (customTo && nextFrom && nextFrom > customTo) setCustomTo(nextFrom);
                      setLimit(pageSize);
                    }}
                  />
                </InputGroup>
                <InputGroup className="min-w-0 flex-1 sm:w-44 sm:flex-none">
                  <InputGroupAddon>
                    <InputGroupText>{tf("to")}</InputGroupText>
                  </InputGroupAddon>
                  <InputGroupInput
                    type="date"
                    value={customTo}
                    min={customFrom || undefined}
                    max={today}
                    aria-label={tr("toDate")}
                    onChange={(event) => {
                      const nextTo = event.target.value > today ? today : event.target.value;
                      setCustomTo(nextTo);
                      if (customFrom && nextTo && nextTo < customFrom) setCustomFrom(nextTo);
                      setLimit(pageSize);
                    }}
                  />
                </InputGroup>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={tf("clearRange")}
                  onClick={() => {
                    setPeriod("all");
                    setCustomFrom("");
                    setCustomTo("");
                    setLimit(pageSize);
                  }}
                >
                  <X />
                </Button>
              </div>
            ) : null}
            <MonthYearPicker
              value={period}
              label={periodLabel}
              options={periodOptions}
              triggerClassName="sm:min-w-44"
              onChange={(next) => {
                setPeriod(next);
                setLimit(pageSize);
              }}
            />
          </div>
        </div>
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
            <div className="overflow-hidden rounded-[var(--card-radius)] border bg-card px-5 pt-3 pb-1 shadow-card">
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
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent font-display text-[11px] font-semibold text-accent-foreground">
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
                  onItemClick={setDetailTx}
                  renderItem={(t) => (
                    <>
                      <CategoryIcon
                        name={t.category?.name}
                        emoji={t.category?.emoji}
                        className="size-9 rounded-full text-lg"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex items-center gap-1.5 truncate font-medium capitalize">
                          {t.category?.name || tr("transaction")}
                          {!t.category ? (
                            <span
                              className="inline-flex shrink-0 cursor-help rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                              role="button"
                              aria-label={tr("needsCategory")}
                              title={tr("needsCategory")}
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
                          ) : null}
                          {t.recurringExpenseId ? (
                            <Repeat
                              className="size-3.5 shrink-0 text-muted-foreground"
                              aria-label={tr("recurring")}
                            />
                          ) : null}
                        </span>
                        {t.note ? (
                          <span className="truncate text-xs text-muted-foreground">{t.note}</span>
                        ) : null}
                        <TagChips note={t.note} onTagClick={applyTag} />
                      </div>
                      <MoneyAmount
                        value={t.direction === "EXPENSE" ? -t.amount : t.amount}
                        currency={currency}
                        colored
                        signed
                        className="shrink-0 font-mono font-semibold"
                      />
                    </>
                  )}
                />
              )}
            </div>

            {hasMore ? (
              <div className="flex justify-center">
                <Button onClick={() => setLimit((l) => l + pageSize)}>{tr("loadMore")}</Button>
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
