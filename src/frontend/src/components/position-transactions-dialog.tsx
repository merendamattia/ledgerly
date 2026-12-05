"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { ArrowLeft, Check, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RowActions } from "@/components/row-actions";
import { MoneyAmount } from "@/components/money-amount";
import { PrivateNumber } from "@/components/private-number";
import { usePrivacyMode } from "@/components/privacy-mode";
import {
  EMBEDDED_FORM_CLASS,
  InvestmentMovementForm,
  type MovementValues,
} from "@/components/add-transaction-dialog";
import type { SelectedTicker } from "@/components/ticker-search";
import { useDashboard, type DashboardData } from "@/hooks/use-dashboard";
import {
  useInvestmentTransactions,
  useUpdateInvestmentTx,
  useDeleteInvestmentTx,
  useSetManualPrice,
  useRenameTicker,
  type InvestmentTransaction,
} from "@/hooks/use-investments";

type Holding = DashboardData["netWorth"]["holdings"][number];
import {
  formatNumber,
  formatPercent,
  formatDate,
} from "@/lib/format";
import { useLocaleLabels } from "@/hooks/use-locale-labels";
import { cn } from "@/lib/utils";

/**
 * Renders the drill-down dialog for one investment position and its movements.
 *
 * The holding metrics are recomputed server-side after any movement change.
 */
export function PositionTransactionsDialog({
  holding,
  open,
  onOpenChange,
  onAddMovement,
}: {
  holding: Holding;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddMovement: () => void;
}) {
  const t = useTranslations("positionDialog");
  const tc = useTranslations("common");
  const { data: dashboard } = useDashboard();
  const baseCurrency = dashboard?.netWorth.baseCurrency ?? "EUR";
  const txs = useInvestmentTransactions({ tickerId: holding.tickerId });
  const [editingId, setEditingId] = useState<string | null>(null);

  const rows = txs.data ?? [];
  const editingTx = rows.find((tx) => tx.id === editingId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {editingTx ? (
          <>
            <DialogHeader className="flex-row items-center gap-2">
              <Button variant="ghost" size="icon-sm" className="-ml-1.5" onClick={() => setEditingId(null)} aria-label={t("cancelEdit")}>
                <ArrowLeft />
              </Button>
              <div className="flex min-w-0 flex-col gap-0.5">
                <DialogTitle>{t("editMovement")}</DialogTitle>
                <DialogDescription className="truncate">{holding.name}</DialogDescription>
              </div>
            </DialogHeader>
            <MovementEditor tx={editingTx} onDone={() => setEditingId(null)} />
          </>
        ) : (
          <>
            <DialogHeader>
              <EditableTitle tickerId={holding.tickerId} name={holding.name} />
              <DialogDescription>
                {holding.symbol} · {t("movementCount", { count: rows.length })}
              </DialogDescription>
            </DialogHeader>

            {/* Read top to bottom: what it's worth, how it did, then the facts behind it. */}
            <section className="flex flex-col gap-1">
              <p className="text-xs text-muted-foreground">{t("marketValue")}</p>
              <p className="font-mono text-2xl leading-none font-semibold tracking-tight tabular-nums">
                <MoneyAmount value={holding.value} currency={baseCurrency} />
              </p>
              <p className="flex flex-wrap items-baseline gap-x-1.5 text-sm">
                <span
                  className={cn(
                    "font-mono font-semibold tabular-nums",
                    holding.gain < 0 ? "text-negative-ink" : "text-positive",
                  )}
                >
                  <MoneyAmount value={holding.gain} currency={baseCurrency} signed /> (<PrivateNumber text={formatPercent(holding.gainPct)} />)
                </span>
                <span className="text-muted-foreground">{t("plOnInvested")}</span>
              </p>
            </section>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y py-3 sm:grid-cols-4">
              <Fact label={t("quantity")} value={<PrivateNumber text={formatNumber(holding.quantity, 4)} />} />
              <Fact label={t("avgCost")} value={<MoneyAmount value={holding.avgCost} currency={holding.currency} />} />
              <Fact label={t("lastPrice")} value={<MoneyAmount value={holding.price} currency={holding.currency} />} />
              <Fact label={t("invested")} value={<MoneyAmount value={holding.cost} currency={baseCurrency} />} />
            </dl>

            {/* Manually-valued assets (bonds/commodities) have no provider feed, so
                the price is set by hand here. */}
            {holding.provider === "manual" ? (
              <ManualPriceEditor
                tickerId={holding.tickerId}
                currency={holding.currency}
                current={holding.price}
              />
            ) : null}

            <section className="flex min-h-0 flex-col gap-1">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold">{t("movements")}</h3>
                {/* Opens the add-movement sheet (closes this dialog first). */}
                <Button variant="outline" size="sm" onClick={onAddMovement}>
                  <Plus data-icon="inline-start" />
                  {tc("add")}
                </Button>
              </div>
              {txs.isLoading ? (
                <p className="py-6 text-center text-sm text-muted-foreground">{tc("loading")}</p>
              ) : rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
              ) : (
                <div className="flex flex-col">
                  {rows.map((tx) => (
                    <MovementRow key={tx.id} tx={tx} onEdit={() => setEditingId(tx.id)} />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Renders the position title with an inline rename control (custom nickname). */
function EditableTitle({ tickerId, name }: { tickerId: string; name: string }) {
  const t = useTranslations("positionDialog");
  const rename = useRenameTicker();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);

  function save() {
    const next = value.trim();
    if (!next || next === name) {
      setEditing(false);
      return;
    }
    rename.mutate(
      { id: tickerId, name: next },
      {
        onSuccess: () => {
          toast.success(t("nameUpdated"));
          setEditing(false);
        },
        onError: (e) => toast.error(e.message),
      },
    );
  }

  if (editing) {
    return (
      <div className="flex items-center gap-2">
        <DialogTitle className="sr-only">{name}</DialogTitle>
        <Input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") {
              setValue(name);
              setEditing(false);
            }
          }}
          className="h-8 max-w-xs font-display text-lg font-semibold"
        />
        <Button size="icon" className="size-8" disabled={rename.isPending} onClick={save} aria-label={t("saveName")}>
          <Check />
        </Button>
      </div>
    );
  }

  return (
    <DialogTitle className="flex items-center gap-2">
      {name}
      <button
        type="button"
        onClick={() => {
          setValue(name);
          setEditing(true);
        }}
        className="text-muted-foreground transition-colors hover:text-foreground"
        aria-label={t("renameAsset")}
      >
        <Pencil className="size-4" />
      </button>
    </DialogTitle>
  );
}

/** Renders an inline current-price editor for a manually valued asset. */
function ManualPriceEditor({
  tickerId,
  currency,
  current,
}: {
  tickerId: string;
  currency: string;
  current: number;
}) {
  const t = useTranslations("positionDialog");
  const setPrice = useSetManualPrice();
  const [value, setValue] = useState(String(current));
  const { shouldHidePrivateNumbers } = usePrivacyMode();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={`price-${tickerId}`} className="w-full text-sm text-muted-foreground sm:mr-auto sm:w-auto">
        {t("currentPrice", { currency })}
      </label>
      <Input
        id={`price-${tickerId}`}
        type={shouldHidePrivateNumbers ? "password" : "number"}
        inputMode="decimal"
        step="any"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="min-w-0 flex-1 font-mono sm:w-28 sm:flex-none"
      />
      <Button
        variant="outline"
        disabled={setPrice.isPending || !value}
        onClick={() =>
          setPrice.mutate(
            { id: tickerId, price: Number(value) },
            {
              onSuccess: () => toast.success(t("priceUpdated")),
              onError: (e) => toast.error(e.message),
            },
          )
        }
      >
        {t("updatePrice")}
      </Button>
    </div>
  );
}

/** One label/value pair of the position facts. */
function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate font-mono text-sm font-medium tabular-nums">{value}</dd>
    </div>
  );
}

/** Renders one investment movement row with inline edit and delete controls. */
function MovementRow({ tx, onEdit }: { tx: InvestmentTransaction; onEdit: () => void }) {
  const { investmentSides } = useLocaleLabels();
  const t = useTranslations("positionDialog");
  const del = useDeleteInvestmentTx();

  const currency = tx.ticker?.currency ?? "USD";
  const isBuy = tx.side === "BUY";
  // Cash impact: a buy spends qty*price plus the fee; a sell brings in qty*price net of the fee.
  const total = tx.quantity * tx.price + (isBuy ? tx.fee : -tx.fee);

  return (
    <div className="flex items-center gap-3 border-b py-2.5 text-sm last:border-b-0">
      <span
        className={cn(
          "inline-flex w-fit shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold",
          isBuy ? "bg-positive/10 text-positive" : "bg-negative/10 text-negative-ink",
        )}
      >
        {investmentSides[tx.side] ?? tx.side}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-mono text-sm tabular-nums">
          <PrivateNumber text={formatNumber(tx.quantity, 4)} /> × <MoneyAmount value={tx.price} currency={currency} />
          {tx.fee ? (
            <span className="text-muted-foreground">
              {" "}
              + <MoneyAmount value={tx.fee} currency={currency} /> {t("fee")}
            </span>
          ) : null}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {formatDate(tx.date)} · {tx.cashAccount?.name ?? t("noAccount")}
          {tx.note ? ` · ${tx.note}` : ""}
        </span>
      </span>
      <span
        className={cn(
          "shrink-0 text-right font-mono text-sm font-semibold tabular-nums",
          isBuy ? "text-negative-ink" : "text-positive",
        )}
      >
        {isBuy ? "−" : "+"}
        <MoneyAmount value={Math.abs(total)} currency={currency} />
      </span>
      <RowActions
        name={investmentSides[tx.side] ?? tx.side}
        onEdit={onEdit}
        onDelete={() =>
          del.mutate(tx.id, {
            onSuccess: () => toast.success(t("movementDeleted")),
            onError: (e) => toast.error(e.message),
          })
        }
        deleteTitle={t("deleteTitle")}
        deleteDescription={t("deleteDescription")}
      />
    </div>
  );
}

/** The edit form for one movement; replaces the dialog body while open. */
function MovementEditor({ tx, onDone }: { tx: InvestmentTransaction; onDone: () => void }) {
  const t = useTranslations("positionDialog");
  const update = useUpdateInvestmentTx();
  const lockedTicker: SelectedTicker = {
    tickerId: tx.tickerId,
    symbol: tx.ticker?.symbol ?? "",
    name: tx.ticker?.name ?? "",
    type: (tx.ticker?.type ?? "EQUITY") as SelectedTicker["type"],
    currency: tx.ticker?.currency,
  };
  // The form shell is built for the add sheet (24px gutters, pinned submit):
  // bleed it to the dialog edges and use the dialog's 16px gutters instead.
  return (
    <div className={EMBEDDED_FORM_CLASS}>
      <InvestmentMovementForm
        lockedTicker={lockedTicker}
        submitLabel={t("saveChanges")}
        submitting={update.isPending}
        initial={{
          side: tx.side,
          date: String(tx.date).slice(0, 10),
          quantity: String(tx.quantity),
          price: String(tx.price),
          fee: tx.fee ? String(tx.fee) : "",
          note: tx.note ?? "",
          cashAccountId: tx.cashAccountId ?? "",
        }}
        onSubmit={(_tickerId, values: MovementValues) =>
          update.mutate(
            { id: tx.id, ...values },
            {
              onSuccess: () => {
                toast.success(t("movementUpdated"));
                onDone();
              },
              onError: (err) => toast.error(err.message),
            },
          )
        }
      />
    </div>
  );
}
