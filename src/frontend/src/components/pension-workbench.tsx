"use client";

import { useState, type FormEvent, type ReactElement, type ReactNode } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { ClipboardPaste, Landmark, PiggyBank, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { RowActions } from "@/components/row-actions";
import { DataTable, type Column } from "@/components/data-table";
import { MoneyAmount } from "@/components/money-amount";
import { PrivateNumber } from "@/components/private-number";
import { PensionChart } from "@/components/charts/pension-chart";
import { PensionUnitChart } from "@/components/charts/pension-unit-chart";
import { PeriodFilter, sparseWindow } from "@/components/period-filter";
import { PeriodPerformance } from "@/components/period-performance";
import { FilterChoice } from "@/components/filter-choice";
import { CurrencySelect } from "@/components/currency-select";
import {
  useDeletePensionContribution,
  useDeletePensionFund,
  useDeletePensionUnitPrice,
  useDeletePensionValuation,
  usePension,
  useSavePensionContribution,
  useSavePensionFund,
  useSavePensionUnitPrices,
  useSavePensionValuation,
  useUpdatePensionUnitPrice,
  type PensionContribution,
  type PensionFund,
  type PensionUnitPrice,
  type PensionValuation,
} from "@/hooks/use-pension";
import {
  formatFixed,
  formatMoney,
  formatNumber,
  formatPercent,
  monthLabel,
  shortDate,
} from "@/lib/format";
import { parseUnitPrices } from "@/lib/pension-prices";
import { cn } from "@/lib/utils";

const todayIso = () => new Date().toISOString().slice(0, 10);
/** Official statements are month-end: default a new valuation to last month's last day. */
const lastMonthEndIso = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0)).toISOString().slice(0, 10);
};
const toNumber = (value: string) => (value.trim() === "" ? 0 : Number(value));

/** Wealth → Pension: manual official valuations and payslip-split contributions. */
export function PensionWorkbench() {
  const t = useTranslations("pensionPage");
  const { data, isLoading } = usePension();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const funds = data ?? [];
  const fund = funds.find((f) => f.id === selectedId) ?? funds[0];

  if (isLoading) {
    return <Skeleton className="col-span-12 h-[420px] rounded-2xl" />;
  }

  if (!fund) {
    return (
      <Card className="col-span-12 items-center gap-3 p-10 text-center animate-fu">
        <span className="flex size-12 items-center justify-center rounded-xl bg-primary/15 text-foreground">
          <PiggyBank />
        </span>
        <p className="font-display text-lg font-semibold">{t("emptyTitle")}</p>
        <p className="max-w-md text-sm text-muted-foreground">{t("emptyDescription")}</p>
        <FundDialog trigger={<Button><Plus data-icon="inline-start" />{t("addFund")}</Button>} onSaved={setSelectedId} />
      </Card>
    );
  }

  return (
    <>
      {funds.length > 1 ? <FundSwitcher funds={funds} fund={fund} onSelect={setSelectedId} /> : null}
      <FundKpis fund={fund} />
      <FundChartCard fund={fund} />
      <UnitPriceCard fund={fund} />
      <ValuationsCard fund={fund} />
      <UnitPricesCard fund={fund} />
      <ContributionsCard fund={fund} />
    </>
  );
}

/** Cumulative contributions by source topped by the return, with a period filter. */
function FundChartCard({ fund }: { fund: PensionFund }) {
  const t = useTranslations("pensionPage");
  const inv = useTranslations("investmentsPage");
  const ov = useTranslations("overviewPage");
  const [period, setPeriod] = useState<string>("Max");
  const data = sparseWindow(fund.series, period);
  const valued = data.filter((p) => p.value != null);
  const first = valued[0]?.value;
  const last = valued.at(-1)?.value ?? fund.summary.value;
  return (
    <Card className="col-span-12 gap-0 p-5 animate-fu xl:col-span-6">
      <ChartHeader
        title={t("chartTitle")}
        figure={last == null ? "—" : <MoneyAmount value={last} currency={fund.currency} />}
        performance={
          first && last != null && valued.length >= 2 ? (
            <PeriodPerformance
              pct={((last - first) / first) * 100}
              amount={last - first}
              currency={fund.currency}
              period={period}
              label={ov("change")}
            />
          ) : null
        }
      >
        <PeriodFilter value={period} onChange={setPeriod} maxLabel={inv("max")} />
      </ChartHeader>
      {/* The chart fills whatever height the row gets from the unit-value card beside it. */}
      <div className="relative mt-4 min-h-[260px] flex-1 sm:min-h-[300px]">
        {data.length >= 2 ? (
          <div className="absolute inset-0">
            <PensionChart data={data} currency={fund.currency} className="aspect-auto h-full w-full" />
          </div>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            {t("notEnoughHistory")}
          </div>
        )}
      </div>
    </Card>
  );
}

/** Chart card header in the Overview net-worth style: label, big figure, period change; filter on the right. */
function ChartHeader({
  title,
  figure,
  performance,
  children,
}: {
  title: string;
  figure: ReactNode;
  performance: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{title}</p>
        <p className="mt-1.5 font-mono text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">{figure}</p>
        {performance ? <div className="mt-2">{performance}</div> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** Fund switcher, shown only when there are several funds. */
function FundSwitcher({
  funds,
  fund,
  onSelect,
}: {
  funds: PensionFund[];
  fund: PensionFund;
  onSelect: (id: string) => void;
}) {
  const tf = useTranslations("filters");
  return (
    <FilterChoice
      id="fund"
      label={tf("fund")}
      icon={<Landmark />}
      value={fund.id}
      onValueChange={onSelect}
      options={funds.map((f) => ({ value: f.id, label: f.name }))}
      className="col-span-12 w-fit"
    />
  );
}

/** Value, contributed (by source), return and contributions pending a valuation. */
function FundKpis({ fund }: { fund: PensionFund }) {
  const t = useTranslations("pensionPage");
  const s = fund.summary;
  const cur = fund.currency;
  const gainTone = s.gain != null && s.gain < 0 ? "text-negative-ink" : "text-positive";
  return (
    <>
      <Kpi label={t("value")}>
        {s.value == null ? (
          <span className="text-base text-muted-foreground">{t("awaitingValuation")}</span>
        ) : (
          <MoneyAmount value={s.value} currency={cur} />
        )}
        {s.valueDate ? <KpiNote>{t("asOf", { date: shortDate(s.valueDate) })}</KpiNote> : null}
      </Kpi>
      <Kpi label={t("contributed")}>
        <MoneyAmount value={s.contributed.total} currency={cur} />
        <KpiNote>
          {t("tfr")} <PrivateNumber text={formatMoney(s.contributed.tfr, cur)} /> · {t("employeeShort")}{" "}
          <PrivateNumber text={formatMoney(s.contributed.employee, cur)} /> · {t("employerShort")}{" "}
          <PrivateNumber text={formatMoney(s.contributed.employer, cur)} />
        </KpiNote>
      </Kpi>
      <Kpi label={t("return")}>
        {s.gain == null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <MoneyAmount value={s.gain} currency={cur} colored signed />
        )}
        {s.gainPct != null ? <KpiNote className={cn("font-semibold", gainTone)}>{formatPercent(s.gainPct)}</KpiNote> : null}
      </Kpi>
      <Kpi label={t("pending")}>
        <MoneyAmount value={s.pending} currency={cur} />
        <KpiNote>{t("pendingHelp")}</KpiNote>
      </Kpi>
    </>
  );
}

/** Compact KPI tile matching the Overview row: label, figure, one short note. */
function Kpi({ label, children }: { label: string; children: [ReactNode, ReactNode] }) {
  return (
    <Card className="col-span-6 gap-0 p-5 animate-fu xl:col-span-3">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-2.5 font-mono text-2xl font-semibold tabular-nums">{children[0]}</p>
      {children[1]}
    </Card>
  );
}

function KpiNote({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("mt-1 block text-xs text-muted-foreground", className)}>{children}</span>;
}

/** Monthly official valuations (newest first). */
function ValuationsCard({ fund }: { fund: PensionFund }) {
  const t = useTranslations("pensionPage");
  const common = useTranslations("common");
  const del = useDeletePensionValuation();
  const columns: Column<PensionValuation>[] = [
    { header: t("date"), cell: (v) => <span className="font-mono text-xs tabular-nums">{shortDate(v.date)}</span> },
    {
      header: t("value"),
      align: "right",
      cell: (v) => <MoneyAmount value={v.value} currency={fund.currency} className="font-mono font-semibold" />,
    },
    {
      header: t("units"),
      align: "right",
      cell: (v) =>
        v.units == null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <span className="font-mono text-xs tabular-nums"><PrivateNumber text={formatNumber(v.units, 3)} /></span>
        ),
    },
    {
      header: "",
      align: "right",
      cell: (v) => (
        <PensionRowActions
          name={shortDate(v.date)}
          renderEdit={(open, onOpenChange) => <ValuationDialog fund={fund} valuation={v} open={open} onOpenChange={onOpenChange} />}
          onDelete={() =>
            del.mutate(v.id, {
              onSuccess: () => toast.success(t("valuationDeleted")),
              onError: (e) => toast.error(e.message),
            })
          }
          deleteTitle={t("deleteValuationTitle")}
          deleteDescription={t("deleteValuationDescription", { date: shortDate(v.date) })}
        />
      ),
    },
  ];
  return (
    <Card className="col-span-12 flex flex-col gap-3 p-5 animate-fu xl:col-span-6">
      <SectionHeader
        title={t("valuationsTitle")}
        subtitle={t("valuationsSubtitle")}
        action={<ValuationDialog fund={fund} trigger={<Button size="sm"><Plus data-icon="inline-start" />{t("addValuation")}</Button>} />}
      />
      <CappedTable
        title={t("valuationsTitle")}
        columns={columns}
        data={fund.valuations}
        getRowKey={(v) => v.id}
        emptyState={<p className="py-6 text-center text-sm text-muted-foreground">{t("noValuations")}</p>}
      />
    </Card>
  );
}

/** Contributions with their payslip split (newest first). */
function ContributionsCard({ fund }: { fund: PensionFund }) {
  const t = useTranslations("pensionPage");
  const common = useTranslations("common");
  const del = useDeletePensionContribution();
  // Zero splits read as a dash so the sources actually paid stand out in the row.
  const money = (value: number, strong = false) =>
    value === 0 && !strong ? (
      <span className="text-muted-foreground">—</span>
    ) : (
      <MoneyAmount value={value} currency={fund.currency} className={cn("font-mono", strong ? "font-semibold" : "text-muted-foreground")} />
    );
  const columns: Column<PensionContribution>[] = [
    { header: t("date"), cell: (c) => <span className="font-mono text-xs tabular-nums">{shortDate(c.date)}</span> },
    { header: t("tfr"), align: "right", className: "hidden sm:table-cell", cell: (c) => money(c.tfr) },
    { header: t("employee"), align: "right", className: "hidden sm:table-cell", cell: (c) => money(c.employee) },
    { header: t("employer"), align: "right", className: "hidden sm:table-cell", cell: (c) => money(c.employer) },
    { header: t("total"), align: "right", cell: (c) => money(c.total, true) },
    {
      header: "",
      align: "right",
      cell: (c) => (
        <PensionRowActions
          name={shortDate(c.date)}
          renderEdit={(open, onOpenChange) => <ContributionDialog fund={fund} contribution={c} open={open} onOpenChange={onOpenChange} />}
          onDelete={() =>
            del.mutate(c.id, {
              onSuccess: () => toast.success(t("contributionDeleted")),
              onError: (e) => toast.error(e.message),
            })
          }
          deleteTitle={t("deleteContributionTitle")}
          deleteDescription={t("deleteContributionDescription", { date: shortDate(c.date) })}
        />
      ),
    },
  ];
  return (
    <Card className="col-span-12 flex flex-col gap-3 p-5 animate-fu">
      <SectionHeader
        title={t("contributionsTitle")}
        subtitle={t("contributionsSubtitle")}
        action={<ContributionDialog fund={fund} trigger={<Button size="sm"><Plus data-icon="inline-start" />{t("addContribution")}</Button>} />}
      />
      <CappedTable
        title={t("contributionsTitle")}
        columns={columns}
        data={fund.contributions}
        getRowKey={(c) => c.id}
        emptyState={<p className="py-6 text-center text-sm text-muted-foreground">{t("noContributions")}</p>}
      />
    </Card>
  );
}

const VISIBLE_ROWS = 10;

/**
 * The newest rows inline (cards in a row keep the same height); the full list
 * opens in a dialog from a "show all" link under the table.
 */
function CappedTable<T>({
  title,
  columns,
  data,
  getRowKey,
  emptyState,
}: {
  title: string;
  columns: Column<T>[];
  data: T[];
  getRowKey: (row: T) => string;
  emptyState: React.ReactNode;
}) {
  const t = useTranslations("pensionPage");
  const hidden = data.length - VISIBLE_ROWS;
  return (
    <>
      <DataTable columns={columns} data={data.slice(0, VISIBLE_ROWS)} getRowKey={getRowKey} emptyState={emptyState} />
      {hidden > 0 ? (
        <Dialog>
          <DialogTrigger
            render={
              <Button variant="ghost" size="sm" className="mt-auto self-center text-muted-foreground">
                {t("showAll", { count: data.length })}
              </Button>
            }
          />
          <DialogContent className="sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{t("allRows", { count: data.length })}</DialogDescription>
            </DialogHeader>
            <div className="max-h-[65vh] overflow-y-auto">
              <DataTable columns={columns} data={data} getRowKey={getRowKey} />
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

function SectionHeader({ title, subtitle, action }: { title: string; subtitle: string; action: ReactElement }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <p className="font-display text-base font-semibold">{title}</p>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

/** Shared ⋯ menu for a pension row; the row's edit dialog opens from it. */
function PensionRowActions({
  name,
  renderEdit,
  onDelete,
  deleteTitle,
  deleteDescription,
}: {
  name: string;
  renderEdit: (open: boolean, onOpenChange: (open: boolean) => void) => ReactElement;
  onDelete: () => void;
  deleteTitle: string;
  deleteDescription: string;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex justify-end">
      <RowActions
        name={name}
        onEdit={() => setEditing(true)}
        onDelete={onDelete}
        deleteTitle={deleteTitle}
        deleteDescription={deleteDescription}
      />
      {renderEdit(editing, setEditing)}
    </div>
  );
}

/** Shared dialog shell: trigger, title, form body and submit button. */
function FormDialog({
  trigger,
  title,
  description,
  submitLabel,
  pending,
  onSubmit,
  onOpenChange,
  open,
  children,
}: {
  trigger?: ReactElement;
  title: string;
  description: string;
  submitLabel: string;
  pending: boolean;
  onSubmit: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <FieldGroup>
            {children}
            <DialogFooter>
              <Button type="submit" disabled={pending}>{submitLabel}</Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FundDialog({
  fund,
  trigger,
  open: openProp,
  onOpenChange,
  onSaved,
}: {
  fund?: PensionFund;
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSaved?: (id: string) => void;
}) {
  const t = useTranslations("pensionPage");
  const save = useSavePensionFund();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const [name, setName] = useState(fund?.name ?? "");
  const [currency, setCurrency] = useState(fund?.currency ?? "EUR");
  const [note, setNote] = useState(fund?.note ?? "");
  return (
    <FormDialog
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
      title={fund ? t("editFundTitle") : t("newFundTitle")}
      description={t("fundDescription")}
      submitLabel={fund ? t("save") : t("create")}
      pending={save.isPending}
      onSubmit={() =>
        save.mutate(
          { id: fund?.id, name, currency, note: note.trim() || null },
          {
            onSuccess: (result) => {
              toast.success(fund ? t("fundUpdated") : t("fundCreated"));
              setOpen(false);
              if (!fund && "id" in result) onSaved?.(result.id);
            },
            onError: (e) => toast.error(e.message),
          },
        )
      }
    >
      <Field>
        <FieldLabel htmlFor="pension-name">{t("fundName")}</FieldLabel>
        <Input id="pension-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Fon.Te. — Dinamico" required />
      </Field>
      <Field>
        <FieldLabel htmlFor="pension-currency">{t("currency")}</FieldLabel>
        <CurrencySelect id="pension-currency" value={currency} onValueChange={setCurrency} />
      </Field>
      <Field>
        <FieldLabel htmlFor="pension-note">{t("note")}</FieldLabel>
        <Textarea id="pension-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} rows={2} />
      </Field>
    </FormDialog>
  );
}

function ValuationDialog({
  fund,
  valuation,
  trigger,
  open: openProp,
  onOpenChange,
}: {
  fund: PensionFund;
  valuation?: PensionValuation;
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations("pensionPage");
  const save = useSavePensionValuation();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const [date, setDate] = useState(valuation?.date ?? lastMonthEndIso());
  const [value, setValue] = useState(valuation ? String(valuation.value) : "");
  const [units, setUnits] = useState(valuation?.units == null ? "" : String(valuation.units));
  const [note, setNote] = useState(valuation?.note ?? "");
  return (
    <FormDialog
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
      title={valuation ? t("editValuation") : t("addValuation")}
      description={t("valuationDescription")}
      submitLabel={valuation ? t("save") : t("create")}
      pending={save.isPending}
      onSubmit={() =>
        save.mutate(
          {
            fundId: fund.id,
            id: valuation?.id,
            date,
            value: toNumber(value),
            units: units.trim() === "" ? null : Number(units),
            note: note.trim() || null,
          },
          {
            onSuccess: () => {
              toast.success(t("valuationSaved", { date: shortDate(date) }));
              setOpen(false);
              if (!valuation) {
                setValue("");
                setUnits("");
                setNote("");
              }
            },
            onError: (e) => toast.error(e.message),
          },
        )
      }
    >
      <Field>
        <FieldLabel htmlFor="valuation-date">{t("valuationDate")}</FieldLabel>
        <Input id="valuation-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        <FieldDescription>{t("valuationDateHelp")}</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="valuation-value">{t("positionValue", { currency: fund.currency })}</FieldLabel>
        <Input id="valuation-value" type="number" step="0.01" min="0" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} required />
      </Field>
      <Field>
        <FieldLabel htmlFor="valuation-units">{t("unitsOptional")}</FieldLabel>
        <Input id="valuation-units" type="number" step="any" min="0" inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value)} />
      </Field>
      <Field>
        <FieldLabel htmlFor="valuation-note">{t("note")}</FieldLabel>
        <Textarea id="valuation-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} rows={2} />
      </Field>
    </FormDialog>
  );
}

function ContributionDialog({
  fund,
  contribution,
  trigger,
  open: openProp,
  onOpenChange,
}: {
  fund: PensionFund;
  contribution?: PensionContribution;
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations("pensionPage");
  const save = useSavePensionContribution();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const [date, setDate] = useState(contribution?.date ?? todayIso());
  const [tfr, setTfr] = useState(contribution ? String(contribution.tfr) : "");
  const [employee, setEmployee] = useState(contribution ? String(contribution.employee) : "");
  const [employer, setEmployer] = useState(contribution ? String(contribution.employer) : "");
  const [note, setNote] = useState(contribution?.note ?? "");
  const total = toNumber(tfr) + toNumber(employee) + toNumber(employer);
  const amountField = (id: string, label: string, value: string, set: (v: string) => void) => (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} type="number" step="0.01" min="0" inputMode="decimal" value={value} onChange={(e) => set(e.target.value)} placeholder="0.00" />
    </Field>
  );
  return (
    <FormDialog
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
      title={contribution ? t("editContribution") : t("addContribution")}
      description={t("contributionDescription")}
      submitLabel={contribution ? t("save") : t("create")}
      pending={save.isPending}
      onSubmit={() => {
        if (total <= 0) {
          toast.error(t("contributionRequiresAmount"));
          return;
        }
        save.mutate(
          {
            fundId: fund.id,
            id: contribution?.id,
            date,
            tfr: toNumber(tfr),
            employee: toNumber(employee),
            employer: toNumber(employer),
            note: note.trim() || null,
          },
          {
            onSuccess: () => {
              toast.success(t("contributionSaved"));
              setOpen(false);
              if (!contribution) {
                setTfr("");
                setEmployee("");
                setEmployer("");
                setNote("");
              }
            },
            onError: (e) => toast.error(e.message),
          },
        );
      }}
    >
      <Field>
        <FieldLabel htmlFor="contribution-date">{t("contributionDate")}</FieldLabel>
        <Input id="contribution-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        <FieldDescription>{t("contributionDateHelp")}</FieldDescription>
      </Field>
      {amountField("contribution-tfr", t("tfr"), tfr, setTfr)}
      {amountField("contribution-employee", t("employee"), employee, setEmployee)}
      {amountField("contribution-employer", t("employer"), employer, setEmployer)}
      <p className="text-sm text-muted-foreground">
        {t("total")}: <span className="font-mono font-semibold text-foreground tabular-nums"><PrivateNumber text={formatMoney(total, fund.currency)} /></span>
      </p>
      <Field>
        <FieldLabel htmlFor="contribution-note">{t("note")}</FieldLabel>
        <Textarea id="contribution-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} rows={2} placeholder={t("contributionNotePlaceholder")} />
      </Field>
    </FormDialog>
  );
}

const unitValue = (price: number) => formatFixed(price, 3);

function Pct({ value }: { value: number | null }) {
  if (value == null) return <span className="text-muted-foreground">—</span>;
  return (
    <span
      className={cn(
        "font-mono tabular-nums",
        value > 0 ? "text-positive" : value < 0 ? "text-negative-ink" : "text-muted-foreground",
      )}
    >
      {formatPercent(value)}
    </span>
  );
}

/** Compartment performance from the public month-end unit values. */
function UnitPriceCard({ fund }: { fund: PensionFund }) {
  const t = useTranslations("pensionPage");
  const inv = useTranslations("investmentsPage");
  const ov = useTranslations("overviewPage");
  const [period, setPeriod] = useState<string>("Max");
  const stats = fund.unitStats;
  const history = sparseWindow([...fund.unitPrices].reverse(), period); // oldest first
  const first = history[0]?.price;
  const last = history.at(-1)?.price;
  const change = first && last != null && history.length >= 2 ? last - first : null;
  const metrics = [
    { label: t("monthReturn"), value: stats.monthPct },
    { label: t("ytdReturn"), value: stats.ytdPct },
    { label: t("oneYearReturn"), value: stats.oneYearPct },
    { label: t("sinceStartReturn"), value: stats.sincePct },
  ];
  return (
    <Card className="col-span-12 gap-0 p-5 animate-fu xl:col-span-6">
      <ChartHeader
        title={t("unitTitle")}
        figure={last == null ? "—" : unitValue(last)}
        performance={
          change != null && first ? (
            <PeriodPerformance
              pct={(change / first) * 100}
              amount={change}
              amountText={`${change >= 0 ? "+" : "−"}${unitValue(Math.abs(change))}`}
              period={period}
              label={ov("change")}
            />
          ) : null
        }
      >
        {stats.latest ? <PeriodFilter value={period} onChange={setPeriod} maxLabel={inv("max")} /> : null}
      </ChartHeader>
      {stats.latest ? (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-y border-border py-2.5 sm:grid-cols-4">
            {metrics.map((m) => (
              <div key={m.label}>
                <dt className="truncate text-xs text-muted-foreground">{m.label}</dt>
                <dd className="mt-0.5 text-base font-semibold">
                  <Pct value={m.value} />
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-3">
            {history.length >= 2 ? (
              <PensionUnitChart data={history} className="h-[240px] w-full sm:h-[260px]" />
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">{t("unitNotEnoughHistory")}</p>
            )}
          </div>
        </>
      ) : (
        <p className="mt-4 max-w-xl text-sm text-muted-foreground">{t("unitEmpty")}</p>
      )}
    </Card>
  );
}

/** Recorded unit values (newest first) with edit/delete. */
function UnitPricesCard({ fund }: { fund: PensionFund }) {
  const t = useTranslations("pensionPage");
  const common = useTranslations("common");
  const del = useDeletePensionUnitPrice();
  const columns: Column<PensionUnitPrice>[] = [
    { header: t("month"), cell: (p) => <span className="font-mono text-xs tabular-nums">{shortDate(p.date)}</span> },
    {
      header: t("unitValue"),
      align: "right",
      cell: (p) => <span className="font-mono font-semibold tabular-nums">{unitValue(p.price)}</span>,
    },
    {
      header: "",
      align: "right",
      cell: (p) => (
        <PensionRowActions
          name={shortDate(p.date)}
          renderEdit={(open, onOpenChange) => <UnitPriceDialog fund={fund} price={p} open={open} onOpenChange={onOpenChange} />}
          onDelete={() =>
            del.mutate(p.id, {
              onSuccess: () => toast.success(t("unitPriceDeleted")),
              onError: (e) => toast.error(e.message),
            })
          }
          deleteTitle={t("deleteUnitPriceTitle")}
          deleteDescription={t("deleteUnitPriceDescription", { date: shortDate(p.date) })}
        />
      ),
    },
  ];
  return (
    <Card className="col-span-12 flex flex-col gap-3 p-5 animate-fu xl:col-span-6">
      <SectionHeader
        title={t("unitPricesTitle")}
        subtitle={t("unitPricesSubtitle", { count: fund.unitPrices.length })}
        action={
          <div className="flex flex-wrap gap-2">
            <PasteUnitPricesDialog
              fund={fund}
              trigger={
                <Button variant="outline" size="sm">
                  <ClipboardPaste data-icon="inline-start" />
                  {t("pastePrices")}
                </Button>
              }
            />
            <UnitPriceDialog
              fund={fund}
              trigger={
                <Button size="sm">
                  <Plus data-icon="inline-start" />
                  {t("addUnitPrice")}
                </Button>
              }
            />
          </div>
        }
      />
      <CappedTable
        title={t("unitPricesTitle")}
        columns={columns}
        data={fund.unitPrices}
        getRowKey={(p) => p.id}
        emptyState={<p className="py-6 text-center text-sm text-muted-foreground">{t("noUnitPrices")}</p>}
      />
    </Card>
  );
}

function UnitPriceDialog({
  fund,
  price,
  trigger,
  open: openProp,
  onOpenChange,
}: {
  fund: PensionFund;
  price?: PensionUnitPrice;
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations("pensionPage");
  const add = useSavePensionUnitPrices();
  const update = useUpdatePensionUnitPrice();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };
  const [date, setDate] = useState(price?.date ?? lastMonthEndIso());
  const [value, setValue] = useState(price ? String(price.price) : "");
  const handlers = {
    onSuccess: () => {
      toast.success(t("unitPriceSaved", { date: shortDate(date) }));
      setOpen(false);
      if (!price) setValue("");
    },
    onError: (e: Error) => toast.error(e.message),
  };
  return (
    <FormDialog
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
      title={price ? t("editUnitPrice") : t("addUnitPrice")}
      description={t("unitPriceDescription")}
      submitLabel={price ? t("save") : t("create")}
      pending={add.isPending || update.isPending}
      onSubmit={() => {
        const input = { date, price: Number(value) };
        if (price) update.mutate({ id: price.id, ...input }, handlers);
        else add.mutate({ fundId: fund.id, prices: [input] }, handlers);
      }}
    >
      <Field>
        <FieldLabel htmlFor="unit-date">{t("unitDate")}</FieldLabel>
        <Input id="unit-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        <FieldDescription>{t("valuationDateHelp")}</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="unit-price">{t("unitValue")}</FieldLabel>
        <Input id="unit-price" type="number" step="any" min="0" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="26.659" required />
      </Field>
    </FormDialog>
  );
}

/** Bulk entry: paste a year of the fund's public table and save every month at once. */
function PasteUnitPricesDialog({ fund, trigger }: { fund: PensionFund; trigger: ReactElement }) {
  const t = useTranslations("pensionPage");
  const save = useSavePensionUnitPrices();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [text, setText] = useState("");
  const parsed = parseUnitPrices(text, Number(year));
  return (
    <FormDialog
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
      title={t("pastePricesTitle")}
      description={t("pastePricesDescription")}
      submitLabel={t("savePrices", { count: parsed.length })}
      pending={save.isPending || parsed.length === 0}
      onSubmit={() =>
        save.mutate(
          { fundId: fund.id, prices: parsed },
          {
            onSuccess: ({ saved }) => {
              toast.success(t("pricesSaved", { count: saved }));
              setOpen(false);
              setText("");
            },
            onError: (e) => toast.error(e.message),
          },
        )
      }
    >
      <Field>
        <FieldLabel htmlFor="paste-year">{t("year")}</FieldLabel>
        <Input id="paste-year" type="number" min="1990" max="2100" value={year} onChange={(e) => setYear(e.target.value)} required />
        <FieldDescription>{t("pasteYearHelp")}</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="paste-text">{t("pasteText")}</FieldLabel>
        <Textarea id="paste-text" value={text} onChange={(e) => setText(e.target.value)} rows={7} placeholder={"Ottobre\n26,659\nSettembre\n26,576"} className="font-mono text-sm" />
      </Field>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {parsed.length === 0
          ? t("pasteNothingFound")
          : t("pasteFound", {
              count: parsed.length,
              from: monthLabel(parsed[0].date),
              to: monthLabel(parsed.at(-1)!.date),
            })}
      </p>
    </FormDialog>
  );
}

/** Settings → pension funds: create, rename and delete the funds tracked under Wealth → Pension. */
export function PensionFundsSettingsCard() {
  const t = useTranslations("pensionPage");
  const { data } = usePension();
  const funds = data ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("funds")}</CardTitle>
        <CardDescription>{t("settingsDescription")}</CardDescription>
        <CardAction>
          <FundDialog
            trigger={
              <Button variant="outline" size="sm">
                <Plus data-icon="inline-start" />
                {t("addFund")}
              </Button>
            }
          />
        </CardAction>
      </CardHeader>
      <CardContent>
        {funds.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("emptyTitle")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {funds.map((fund) => (
              <FundRow key={fund.id} fund={fund} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** One fund in the settings list: click the name to edit, ⋯ for edit and delete. */
function FundRow({ fund }: { fund: PensionFund }) {
  const t = useTranslations("pensionPage");
  const del = useDeletePensionFund();
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex items-center justify-between gap-1 rounded-lg border bg-card py-1.5 ps-3 pe-1.5">
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="flex min-w-0 flex-col text-left underline-offset-4 outline-none hover:underline focus-visible:underline"
      >
        <span className="truncate text-sm font-medium">{fund.name}</span>
        {fund.note ? <span className="truncate text-xs text-muted-foreground">{fund.note}</span> : null}
      </button>
      <RowActions
        name={fund.name}
        onEdit={() => setEditing(true)}
        onDelete={() =>
          del.mutate(fund.id, {
            onSuccess: () => toast.success(t("fundDeleted")),
            onError: (e) => toast.error(e.message),
          })
        }
        deleteTitle={t("deleteFundTitle")}
        deleteDescription={t("deleteFundDescription", { name: fund.name })}
      />
      <FundDialog fund={fund} open={editing} onOpenChange={setEditing} />
    </div>
  );
}
