"use client";

import { Fragment, useMemo, useState, type ReactElement } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Layers3, Plus, Search } from "lucide-react";
import { AddAccountDialog, type SnapshotNoteHistoryItem } from "@/components/add-account-dialog";
import { CurrencySelect } from "@/components/currency-select";
import { MoneyAmount } from "@/components/money-amount";
import { RowActions } from "@/components/row-actions";
import { useFilterLabels } from "@/components/use-filter-labels";
import {
  Filters,
  createFilterQuery,
  flattenFilterConditions,
  type FilterField,
  type FilterQuery,
} from "@/components/reui/filters/filters";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useAccounts, useCashSnapshots, useDeleteAccount, type Account } from "@/hooks/use-accounts";
import {
  useCreateDebt,
  useDebts,
  useDebtSnapshots,
  useDeleteDebt,
  useUpdateDebt,
  type Debt,
} from "@/hooks/use-debts";
import { formatDate, numericDate, shortDate, todayISO } from "@/lib/format";
import { cn, compareText } from "@/lib/utils";
import { DatePicker } from "@/components/date-picker";
import { Hint } from "@/components/hint";

type Section = Account["category"] | "DEBT";

/** Each section keeps one categorical color: a tinted header row and a dot. */
const SECTIONS = [
  { value: "LIQUIDITY", labelKey: "liquidity", tint: "bg-chart-2/15 hover:bg-chart-2/15 dark:bg-chart-2/10 dark:hover:bg-chart-2/10", dot: "bg-chart-2" },
  { value: "CREDIT", labelKey: "credits", tint: "bg-chart-4/20 hover:bg-chart-4/20 dark:bg-chart-4/10 dark:hover:bg-chart-4/10", dot: "bg-chart-4" },
  { value: "OTHER_ASSET", labelKey: "otherAssets", tint: "bg-chart-3/15 hover:bg-chart-3/15 dark:bg-chart-3/10 dark:hover:bg-chart-3/10", dot: "bg-chart-3" },
  { value: "DEBT", labelKey: "debts", tint: "bg-negative/15 hover:bg-negative/15 dark:bg-negative/10 dark:hover:bg-negative/10", dot: "bg-negative" },
] as const;

interface LedgerRow {
  key: string;
  section: Section;
  name: string;
  type: string;
  note: string | null;
  currency: string;
  /** Signed for net worth: debts are negative. */
  value: number;
  notes: SnapshotNoteHistoryItem[];
  updatedAt: string;
  /** Net-worth change from the previous distinct amount, if any. */
  change: number | null;
  /** Day of the last snapshot before the amount changed. */
  previous: string | null;
  /** Every snapshot, oldest first, for the trend line. */
  history: { day: string; value: number }[];
  account?: Account;
  debt?: Debt;
}

const order = (section: Section) => SECTIONS.findIndex((s) => s.value === section);

/** Groups snapshot notes by owner, newest first. */
function notesBy<T extends { date: string | Date; note?: string | null }>(items: T[] | undefined, owner: (item: T) => string) {
  const byOwner = new Map<string, SnapshotNoteHistoryItem[]>();
  for (const item of items ?? []) {
    const text = item.note?.trim();
    if (!text) continue;
    const date = item.date instanceof Date ? item.date.toISOString() : item.date;
    const list = byOwner.get(owner(item)) ?? [];
    list.push({ date: date.slice(0, 10), note: text });
    byOwner.set(owner(item), list);
  }
  for (const list of byOwner.values()) list.sort((a, b) => b.date.localeCompare(a.date));
  return byOwner;
}

/** Per owner: full snapshot history and the most recent change in amount. */
function snapshotHistoryBy<T extends { date: string | Date }>(
  items: T[] | undefined,
  owner: (item: T) => string,
  value: (item: T) => number,
  currentAmounts: ReadonlyMap<string, number>,
) {
  const byOwner = new Map<string, { day: string; value: number }[]>();
  for (const item of items ?? []) {
    const day = (item.date instanceof Date ? item.date.toISOString() : item.date).slice(0, 10);
    byOwner.set(owner(item), [...(byOwner.get(owner(item)) ?? []), { day, value: value(item) }]);
  }
  const latest = new Map<string, { change: number | null; previous: string | null; history: { day: string; value: number }[] }>();
  const today = new Date().toISOString().slice(0, 10);
  for (const [id, list] of byOwner) {
    list.sort((a, b) => b.day.localeCompare(a.day));
    const currentAmount = currentAmounts.get(id);
    // Compare from the amount in the row, even if a newer dated point is already eligible.
    const last = list.find((point) => point.day <= today && point.value === currentAmount);
    const previous = last && list.find((point) => point.day < last.day && point.value !== last.value);
    latest.set(id, {
      change: last && previous ? last.value - previous.value : null,
      previous: previous?.day ?? null,
      history: list.reverse(),
    });
  }
  return latest;
}

/**
 * A row's whole snapshot history as a bare line, x placed by date so uneven gaps stay uneven.
 * Shape only, no amounts, so privacy mode can keep it.
 */
function Sparkline({ points: history }: { points: { day: string; value: number }[] }) {
  if (history.length < 2) return <span className="font-mono text-xs text-muted-foreground">—</span>;
  const values = history.map((point) => point.value);
  const times = history.map((point) => Date.parse(point.day));
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const duration = times.at(-1)! - times[0] || 1;
  const points = history
    .map((point, i) => `${((times[i] - times[0]) / duration) * 100},${22 - ((point.value - min) / span) * 20}`)
    .join(" ");
  const trend = values.at(-1)! - values[0];
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      className={cn(
        "mx-auto h-6 w-24",
        trend > 0 ? "text-positive" : trend < 0 ? "text-negative" : "text-muted-foreground",
      )}
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * Wealth → Accounts: every cash account, credit, other asset and debt in one
 * ledger table, filtered by section and text, with section subtotals. Values
 * change through the row's ⋯ → Edit; the server records each change as a
 * snapshot on the chosen day.
 */
export function AccountsLedger({ currency }: { currency: string }) {
  const t = useTranslations("snapshots");
  const tf = useTranslations("filters");
  const { labels, operatorLabels } = useFilterLabels();
  const accounts = useAccounts();
  const debts = useDebts();
  const cashSnapshots = useCashSnapshots();
  const debtSnapshots = useDebtSnapshots();
  const deleteAccount = useDeleteAccount();
  const deleteDebt = useDeleteDebt();
  const [query, setQuery] = useState<FilterQuery>(() => createFilterQuery());
  // One edit dialog for the whole table; the row stays set while it closes.
  const [editing, setEditing] = useState<LedgerRow | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const rows = useMemo<LedgerRow[]>(() => {
    const accountNotes = notesBy(cashSnapshots.data, (s) => s.cashAccountId);
    const debtNotes = notesBy(debtSnapshots.data, (s) => s.debtId);
    const accountHistory = snapshotHistoryBy(
      cashSnapshots.data,
      (s) => s.cashAccountId,
      (s) => Number(s.balance),
      new Map(accounts.data?.map((a) => [a.id, a.balance])),
    );
    // Debts count against net worth, so a growing debt is a negative change.
    const debtHistory = snapshotHistoryBy(
      debtSnapshots.data,
      (s) => s.debtId,
      (s) => -Number(s.amount),
      new Map(debts.data?.map((d) => [d.id, -d.amount])),
    );
    return [
      ...(accounts.data ?? [])
        .filter((a) => a.type !== "BROKER")
        .map((a) => {
          const notes = accountNotes.get(a.id) ?? [];
          const history = accountHistory.get(a.id);
          return {
            key: `a:${a.id}`, section: a.category, name: a.name, type: a.type,
            note: a.note || notes[0]?.note || null, currency: a.currency, value: a.balance, notes,
            updatedAt: a.updatedAt,
            change: history?.change ?? null,
            previous: history?.previous ?? null,
            history: history?.history ?? [], account: a,
          };
        }),
      ...(debts.data ?? []).map((d) => {
        const notes = debtNotes.get(d.id) ?? [];
        const history = debtHistory.get(d.id);
        return {
          key: `d:${d.id}`, section: "DEBT" as const, name: d.name, type: d.type,
          note: d.note || notes[0]?.note || null, currency: d.currency, value: -d.amount, notes,
          updatedAt: d.updatedAt,
          change: history?.change ?? null,
          previous: history?.previous ?? null,
          history: history?.history ?? [], debt: d,
        };
      }),
    ].sort((a, b) => order(a.section) - order(b.section) || compareText(a.name, b.name));
  }, [accounts.data, debts.data, cashSnapshots.data, debtSnapshots.data]);

  const conditions = flattenFilterConditions(query);
  const sections = conditions.find((c) => c.field === "section")?.values as Section[] | undefined;
  const search = (conditions.find((c) => c.field === "search")?.values[0] as string | undefined)?.trim().toLowerCase();
  const visible = rows.filter(
    (row) =>
      (!sections?.length || sections.includes(row.section)) &&
      (!search || `${row.name} ${row.note ?? ""} ${row.type}`.toLowerCase().includes(search)),
  );
  const groups = SECTIONS.map((s) => ({ ...s, rows: visible.filter((r) => r.section === s.value) })).filter(
    (g) => g.rows.length > 0,
  );
  const net = visible.reduce((sum, row) => sum + row.value, 0);
  const isLoading = accounts.isLoading || debts.isLoading;

  const edit = (row: LedgerRow) => {
    setEditing(row);
    setEditOpen(true);
  };
  const remove = (row: LedgerRow) =>
    (row.debt ? deleteDebt : deleteAccount).mutate((row.debt ?? row.account)!.id, {
      onSuccess: () => toast.success(row.debt ? t("debtDeleted") : t("accountDeleted")),
      onError: (e) => toast.error(e.message),
    });

  const fields: FilterField[] = [
    {
      id: "section",
      label: tf("section"),
      icon: <Layers3 />,
      type: "multiselect",
      searchable: false,
      operators: [{ value: "is_any_of", label: operatorLabels.is_any_of }],
      options: SECTIONS.map((s) => ({ value: s.value, label: tf(s.labelKey) })),
    },
    {
      id: "search",
      label: tf("search"),
      icon: <Search />,
      type: "text",
      operators: [{ value: "contains", label: operatorLabels.contains }],
    },
  ];

  return (
    <div className="col-span-12 flex flex-col gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Filters
          className="min-w-0"
          fields={fields}
          query={query}
          onQueryChange={setQuery}
          onBeforeQueryChange={(_next, details) => details.reason !== "negate" && details.reason !== "duplicate"}
          labels={{ ...labels, clear: tf("clearAll") }}
          operatorLabels={operatorLabels}
          size="sm"
          showClear
        />
        <div className="ms-auto flex gap-2">
          <AddAccountDialog
            trigger={
              <Button variant="outline" size="sm">
                <Plus data-icon="inline-start" />
                {t("addAccount")}
              </Button>
            }
          />
          <DebtDialog
            trigger={
              <Button variant="outline" size="sm">
                <Plus data-icon="inline-start" />
                {t("addDebt")}
              </Button>
            }
          />
        </div>
      </div>

      <Card className="gap-0 overflow-hidden p-0">
        <CardHeader className="flex flex-row items-start justify-between gap-4 border-b p-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <CardTitle>{t("title")}</CardTitle>
            <CardDescription className="text-xs">{t("count", { count: visible.length })}</CardDescription>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-0.5">
            <span className="text-xs text-muted-foreground">{t("net")}</span>
            <MoneyAmount
              value={net}
              currency={currency}
              className={cn("font-mono text-lg font-semibold tabular-nums", net < 0 && "text-negative-ink")}
            />
          </div>
        </CardHeader>

        {isLoading ? (
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        ) : visible.length === 0 ? (
          <Empty className="min-h-48">
            <EmptyHeader>
              <EmptyTitle>{rows.length ? t("noMatch") : t("empty")}</EmptyTitle>
              <EmptyDescription>{rows.length ? t("noMatchHint") : t("emptyHint")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table>
            <TableHeader className="max-sm:sr-only">
              <TableRow className="text-xs">
                <TableHead className="w-2/5 ps-4">{t("name")}</TableHead>
                <TableHead className="text-center">{t("lastModified")}</TableHead>
                <TableHead className="text-center max-sm:hidden">{t("change")}</TableHead>
                <TableHead className="text-center max-md:hidden">{t("trend")}</TableHead>
                <TableHead className="text-right">{t("value")}</TableHead>
                <TableHead>
                  <span className="sr-only">{t("actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((group) => (
                <Fragment key={group.value}>
                  <TableRow className={group.tint}>
                    <TableCell className="ps-4 text-sm font-semibold">
                      <span aria-hidden className={cn("me-2 inline-block size-2 rounded-full", group.dot)} />
                      {tf(group.labelKey)}
                      <span className="ms-1.5 font-normal text-muted-foreground">{group.rows.length}</span>
                    </TableCell>
                    <TableCell />
                    <TableCell className="max-sm:hidden" />
                    <TableCell className="max-md:hidden" />
                    <TableCell className="text-right">
                      <MoneyAmount
                        value={group.rows.reduce((sum, row) => sum + row.value, 0)}
                        currency={currency}
                        className="font-mono text-sm font-semibold tabular-nums"
                      />
                    </TableCell>
                    <TableCell />
                  </TableRow>
                  {group.rows.map((row) => (
                    <TableRow key={row.key}>
                      <TableCell className="max-w-0 ps-4">
                        <div className="flex min-w-0 flex-col">
                          <button
                            type="button"
                            onClick={() => edit(row)}
                            className="w-fit max-w-full truncate text-left font-medium underline-offset-4 outline-none hover:underline focus-visible:underline"
                          >
                            {row.name}
                          </button>
                          {row.note ? (
                            <Hint label={row.note}>
                              <span className="truncate text-xs text-muted-foreground">{row.note}</span>
                            </Hint>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-center font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                        <Hint label={t("lastModifiedOn", { date: formatDate(row.updatedAt) })}>
                          <time dateTime={row.updatedAt}>
                            <span className="md:hidden">{numericDate(row.updatedAt)}</span>
                            <span className="hidden md:inline">{shortDate(row.updatedAt)}</span>
                          </time>
                        </Hint>
                      </TableCell>
                      <TableCell className="text-center text-xs whitespace-nowrap max-sm:hidden">
                        {row.change !== null ? (
                          <Hint label={row.previous ? t("changeSince", { date: formatDate(row.previous) }) : undefined}>
                            <span>
                              <MoneyAmount value={row.change} currency={row.currency} colored signed />
                            </span>
                          </Hint>
                        ) : (
                          <span className="font-mono text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center max-md:hidden">
                        <Hint
                          label={
                            row.history.length > 1
                              ? t("trendSince", { count: row.history.length, date: formatDate(row.history[0].day) })
                              : undefined
                          }
                        >
                          <span className="inline-flex">
                            <Sparkline points={row.history} />
                          </span>
                        </Hint>
                      </TableCell>
                      <TableCell className="text-right">
                        <MoneyAmount
                          value={row.value}
                          currency={row.currency}
                          className={cn("font-mono tabular-nums", row.value < 0 && "text-negative-ink")}
                        />
                      </TableCell>
                      <TableCell className="pe-2">
                        <div className="flex justify-end">
                          <RowActions
                            name={row.name}
                            onEdit={() => edit(row)}
                            onDelete={() => remove(row)}
                            deleteTitle={row.debt ? t("deleteDebtTitle") : t("deleteAccountTitle")}
                            deleteDescription={
                              row.debt
                                ? t("deleteDebtDescription", { name: row.name })
                                : t("deleteAccountDescription", { name: row.name })
                            }
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <AddAccountDialog
        account={editing?.account}
        noteHistory={editing?.notes}
        open={editOpen && !!editing?.account}
        onOpenChange={setEditOpen}
      />
      <DebtDialog
        debt={editing?.debt}
        noteHistory={editing?.notes}
        open={editOpen && !!editing?.debt}
        onOpenChange={setEditOpen}
      />
    </div>
  );
}

/** Creates or edits a tracked debt; the amount is recorded as a snapshot on the chosen day. */
function DebtDialog({
  debt,
  trigger,
  noteHistory = [],
  open: openProp,
  onOpenChange,
}: {
  debt?: Debt;
  trigger?: ReactElement;
  noteHistory?: SnapshotNoteHistoryItem[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations("snapshots");
  const editing = debt != null;
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO);
  const [note, setNote] = useState("");
  const create = useCreateDebt();
  const update = useUpdateDebt();

  // Load the debt into the fields each time the dialog opens.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(debt?.name ?? "");
      setCurrency(debt?.currency ?? "EUR");
      setAmount(debt ? String(debt.amount) : "");
      setDate(todayISO());
      setNote(debt?.note ?? "");
    }
  }

  function setOpen(next: boolean) {
    setOpenState(next);
    onOpenChange?.(next);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const payload = { name, currency, amount: Number(amount), note: note || null, snapshotDate: date };
    const opts = {
      onSuccess: () => {
        toast.success(editing ? t("debtUpdated") : t("debtAdded"));
        setOpen(false);
      },
      onError: (err: Error) => toast.error(err.message),
    };
    if (editing) update.mutate({ id: debt.id, ...payload }, opts);
    else create.mutate(payload, opts);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? t("editDebtTitle") : t("newDebtTitle")}</DialogTitle>
          <DialogDescription>{editing ? t("editDebtDescription") : t("newDebtDescription")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="debt-name">{t("name")}</FieldLabel>
              <Input id="debt-name" value={name} onChange={(e) => setName(e.target.value)} required />
            </Field>
            <Field>
              <FieldLabel htmlFor="debt-currency">{t("currency")}</FieldLabel>
              <CurrencySelect id="debt-currency" value={currency} onValueChange={setCurrency} />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="debt-amount">{t("amount")}</FieldLabel>
                <Input
                  id="debt-amount"
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="font-mono tabular-nums"
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="debt-date">{t("amountDate")}</FieldLabel>
                <DatePicker id="debt-date" value={date} max={todayISO()} onChange={setDate} required />
              </Field>
            </div>
            <FieldDescription className="-mt-3">{t("amountDateHelp")}</FieldDescription>
            <Field>
              <FieldLabel htmlFor="debt-note">{t("note")}</FieldLabel>
              <Textarea id="debt-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} rows={3} />
            </Field>
            {editing ? (
              <Field>
                <FieldLabel>{t("noteHistory")}</FieldLabel>
                {noteHistory.length > 0 ? (
                  <ol className="flex max-h-44 flex-col divide-y overflow-auto rounded-lg border">
                    {noteHistory.map((item) => (
                      <li key={`${item.date}:${item.note}`} className="flex flex-col gap-1 px-3 py-2">
                        <span className="font-mono text-xs text-muted-foreground">{shortDate(item.date)}</span>
                        <span className="break-words text-sm">{item.note}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <FieldDescription>{t("noteHistoryEmpty")}</FieldDescription>
                )}
              </Field>
            ) : null}
            <DialogFooter>
              <Button type="submit" disabled={create.isPending || update.isPending}>
                {editing ? t("saveChanges") : t("createDebt")}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}
