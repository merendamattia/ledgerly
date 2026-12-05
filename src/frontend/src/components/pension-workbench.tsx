"use client";

import { useState, type FormEvent, type ReactElement } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Coins, Hourglass, PiggyBank, Pencil, Plus, Trash2, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable, type Column } from "@/components/data-table";
import { MoneyAmount } from "@/components/money-amount";
import { PrivateNumber } from "@/components/private-number";
import { StatCard } from "@/components/stat-card";
import { PensionChart } from "@/components/charts/pension-chart";
import {
  SEGMENTED_CONTROL_ACTIVE_CLASS,
  SEGMENTED_CONTROL_CLASS,
  SEGMENTED_CONTROL_INACTIVE_CLASS,
  SEGMENTED_CONTROL_ITEM_CLASS,
} from "@/components/segmented-control";
import {
  useDeletePensionContribution,
  useDeletePensionFund,
  useDeletePensionValuation,
  usePension,
  useSavePensionContribution,
  useSavePensionFund,
  useSavePensionValuation,
  type PensionContribution,
  type PensionFund,
  type PensionValuation,
} from "@/hooks/use-pension";
import { formatMoney, formatNumber, formatPercent, shortDate } from "@/lib/format";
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
      <FundHeader funds={funds} fund={fund} onSelect={setSelectedId} />
      <FundKpis fund={fund} />
      <Card className="col-span-12 gap-0 p-5 animate-fu">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-display text-base font-semibold">{t("chartTitle")}</p>
            <p className="text-xs text-muted-foreground">{t("chartSubtitle")}</p>
          </div>
        </div>
        <div className="mt-4">
          {fund.series.length >= 2 ? (
            <PensionChart data={fund.series} currency={fund.currency} />
          ) : (
            <div className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">
              {t("notEnoughHistory")}
            </div>
          )}
        </div>
      </Card>
      <ValuationsCard fund={fund} />
      <ContributionsCard fund={fund} />
    </>
  );
}

/** Fund switcher (when several), name and fund-level actions. */
function FundHeader({
  funds,
  fund,
  onSelect,
}: {
  funds: PensionFund[];
  fund: PensionFund;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("pensionPage");
  const common = useTranslations("common");
  const del = useDeletePensionFund();
  return (
    <div className="col-span-12 flex flex-wrap items-center justify-between gap-3">
      {funds.length > 1 ? (
        <div role="group" aria-label={t("funds")} className={cn(SEGMENTED_CONTROL_CLASS, "w-full sm:w-fit")}>
          {funds.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={f.id === fund.id}
              onClick={() => onSelect(f.id)}
              className={cn(
                SEGMENTED_CONTROL_ITEM_CLASS,
                f.id === fund.id ? SEGMENTED_CONTROL_ACTIVE_CLASS : SEGMENTED_CONTROL_INACTIVE_CLASS,
              )}
            >
              {f.name}
            </button>
          ))}
        </div>
      ) : (
        <div className="min-w-0">
          <p className="truncate font-display text-xl font-semibold">{fund.name}</p>
          {fund.note ? <p className="truncate text-xs text-muted-foreground">{fund.note}</p> : null}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <FundDialog
          fund={fund}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("editFund", { name: fund.name })}>
              <Pencil />
            </Button>
          }
        />
        <ConfirmDialog
          title={t("deleteFundTitle")}
          description={t("deleteFundDescription", { name: fund.name })}
          confirmLabel={common("delete")}
          confirmVariant="destructive"
          onConfirm={() =>
            del.mutate(fund.id, {
              onSuccess: () => toast.success(t("fundDeleted")),
              onError: (e) => toast.error(e.message),
            })
          }
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("deleteFund", { name: fund.name })}>
              <Trash2 />
            </Button>
          }
        />
        <FundDialog
          onSaved={onSelect}
          trigger={
            <Button variant="outline" size="sm">
              <Plus data-icon="inline-start" />
              {t("addFund")}
            </Button>
          }
        />
      </div>
    </div>
  );
}

/** Value, contributed (by source), return and contributions pending a valuation. */
function FundKpis({ fund }: { fund: PensionFund }) {
  const t = useTranslations("pensionPage");
  const s = fund.summary;
  const cur = fund.currency;
  return (
    <div className="col-span-12 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label={t("value")}
        icon={PiggyBank}
        value={
          s.value == null ? (
            <span className="text-base text-muted-foreground">{t("awaitingValuation")}</span>
          ) : (
            <MoneyAmount value={s.value} currency={cur} className="font-mono text-2xl font-semibold" />
          )
        }
        delta={s.valueDate ? { label: t("asOf", { date: shortDate(s.valueDate) }), tone: "muted" } : undefined}
      />
      <StatCard
        label={t("contributed")}
        icon={Coins}
        value={<MoneyAmount value={s.contributed.total} currency={cur} className="font-mono text-2xl font-semibold" />}
      >
        <p className="mt-2 text-xs text-muted-foreground">
          {t("tfr")} <PrivateNumber text={formatMoney(s.contributed.tfr, cur)} /> ·{" "}
          {t("employee")} <PrivateNumber text={formatMoney(s.contributed.employee, cur)} /> ·{" "}
          {t("employer")} <PrivateNumber text={formatMoney(s.contributed.employer, cur)} />
        </p>
      </StatCard>
      <StatCard
        label={t("return")}
        icon={TrendingUp}
        accent={s.gain != null && s.gain < 0 ? "negative" : "positive"}
        value={
          s.gain == null ? (
            <span className="text-base text-muted-foreground">—</span>
          ) : (
            <MoneyAmount value={s.gain} currency={cur} colored signed className="font-mono text-2xl font-semibold" />
          )
        }
        delta={
          s.gainPct == null
            ? undefined
            : { label: formatPercent(s.gainPct), tone: s.gainPct >= 0 ? "positive" : "negative" }
        }
      />
      <StatCard
        label={t("pending")}
        icon={Hourglass}
        value={<MoneyAmount value={s.pending} currency={cur} className="font-mono text-2xl font-semibold" />}
      >
        <p className="mt-2 text-xs text-muted-foreground">{t("pendingHelp")}</p>
      </StatCard>
    </div>
  );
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
        <RowActions
          edit={<ValuationDialog fund={fund} valuation={v} trigger={<Button variant="ghost" size="icon-sm" aria-label={t("editValuation")}><Pencil /></Button>} />}
          onDelete={() =>
            del.mutate(v.id, {
              onSuccess: () => toast.success(t("valuationDeleted")),
              onError: (e) => toast.error(e.message),
            })
          }
          deleteLabel={t("deleteValuation")}
          deleteTitle={t("deleteValuationTitle")}
          deleteDescription={t("deleteValuationDescription", { date: shortDate(v.date) })}
          confirmLabel={common("delete")}
        />
      ),
    },
  ];
  return (
    <Card className="col-span-12 gap-3 p-5 animate-fu xl:col-span-5">
      <SectionHeader
        title={t("valuationsTitle")}
        subtitle={t("valuationsSubtitle")}
        action={<ValuationDialog fund={fund} trigger={<Button size="sm"><Plus data-icon="inline-start" />{t("addValuation")}</Button>} />}
      />
      <DataTable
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
        <RowActions
          edit={<ContributionDialog fund={fund} contribution={c} trigger={<Button variant="ghost" size="icon-sm" aria-label={t("editContribution")}><Pencil /></Button>} />}
          onDelete={() =>
            del.mutate(c.id, {
              onSuccess: () => toast.success(t("contributionDeleted")),
              onError: (e) => toast.error(e.message),
            })
          }
          deleteLabel={t("deleteContribution")}
          deleteTitle={t("deleteContributionTitle")}
          deleteDescription={t("deleteContributionDescription", { date: shortDate(c.date) })}
          confirmLabel={common("delete")}
        />
      ),
    },
  ];
  return (
    <Card className="col-span-12 gap-3 p-5 animate-fu xl:col-span-7">
      <SectionHeader
        title={t("contributionsTitle")}
        subtitle={t("contributionsSubtitle")}
        action={<ContributionDialog fund={fund} trigger={<Button size="sm"><Plus data-icon="inline-start" />{t("addContribution")}</Button>} />}
      />
      <DataTable
        columns={columns}
        data={fund.contributions}
        getRowKey={(c) => c.id}
        emptyState={<p className="py-6 text-center text-sm text-muted-foreground">{t("noContributions")}</p>}
      />
    </Card>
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

function RowActions({
  edit,
  onDelete,
  deleteLabel,
  deleteTitle,
  deleteDescription,
  confirmLabel,
}: {
  edit: ReactElement;
  onDelete: () => void;
  deleteLabel: string;
  deleteTitle: string;
  deleteDescription: string;
  confirmLabel: string;
}) {
  return (
    <div className="flex justify-end">
      {edit}
      <ConfirmDialog
        title={deleteTitle}
        description={deleteDescription}
        confirmLabel={confirmLabel}
        confirmVariant="destructive"
        onConfirm={onDelete}
        trigger={<Button variant="ghost" size="icon-sm" aria-label={deleteLabel}><Trash2 /></Button>}
      />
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
  trigger: ReactElement;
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
      <DialogTrigger render={trigger} />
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
  onSaved,
}: {
  fund?: PensionFund;
  trigger: ReactElement;
  onSaved?: (id: string) => void;
}) {
  const t = useTranslations("pensionPage");
  const save = useSavePensionFund();
  const [open, setOpen] = useState(false);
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
        <Input id="pension-currency" value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} maxLength={3} required />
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
}: {
  fund: PensionFund;
  valuation?: PensionValuation;
  trigger: ReactElement;
}) {
  const t = useTranslations("pensionPage");
  const save = useSavePensionValuation();
  const [open, setOpen] = useState(false);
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
}: {
  fund: PensionFund;
  contribution?: PensionContribution;
  trigger: ReactElement;
}) {
  const t = useTranslations("pensionPage");
  const save = useSavePensionContribution();
  const [open, setOpen] = useState(false);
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
        {amountField("contribution-tfr", t("tfr"), tfr, setTfr)}
        {amountField("contribution-employee", t("employee"), employee, setEmployee)}
        {amountField("contribution-employer", t("employer"), employer, setEmployer)}
      </div>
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
