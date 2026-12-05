"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { MoneyAmount } from "@/components/money-amount";
import { PrivateNumber } from "@/components/private-number";
import { usePrivacyMode } from "@/components/privacy-mode";
import {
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <EditableTitle tickerId={holding.tickerId} name={holding.name} />
          <DialogDescription>
            {holding.symbol} · {t("movementCount", { count: rows.length })}
          </DialogDescription>
        </DialogHeader>

        {/* Summary metrics */}
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3">
          <Stat label={t("quantity")} value={<PrivateNumber text={formatNumber(holding.quantity, 4)} />} />
          <Stat
            label={t("avgCost")}
            value={<MoneyAmount value={holding.avgCost} currency={holding.currency} />}
          />
          <Stat
            label={t("lastPrice")}
            value={<MoneyAmount value={holding.price} currency={holding.currency} />}
          />
          <Stat label={t("invested")} value={<MoneyAmount value={holding.cost} currency={baseCurrency} />} />
          <Stat
            label={t("marketValue")}
            value={<MoneyAmount value={holding.value} currency={baseCurrency} />}
          />
          <Stat
            label={t("pl")}
            value={
              <span className="flex items-baseline gap-2">
                <MoneyAmount value={holding.gain} currency={baseCurrency} colored signed />
                <span
                  className={cn(
                    "text-[11px] tabular-nums",
                    holding.gainPct >= 0 ? "text-positive" : "text-negative-ink",
                  )}
                >
                  {formatPercent(holding.gainPct)}
                </span>
              </span>
            }
          />
        </div>

        {/* Manually-valued assets (bonds/commodities) have no provider feed, so
            the price is set by hand here. */}
        {holding.provider === "manual" ? (
          <ManualPriceEditor
            tickerId={holding.tickerId}
            currency={holding.currency}
            current={holding.price}
          />
        ) : null}

        {/* Add movement — opens the right-side drawer (closes this dialog first) */}
        <Button className="w-fit" onClick={onAddMovement}>
          <Plus data-icon="inline-start" />
          {t("addMovement")}
        </Button>

        <div className="flex max-h-[50vh] flex-col overflow-auto">
          {txs.isLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{tc("loading")}</p>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <>
              <div className="sticky top-0 z-10 grid grid-cols-[64px_1fr_auto_auto] items-center gap-3 border-b bg-card py-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                <span>{t("side")}</span>
                <span>{t("quantityPrice")}</span>
                <span className="text-right">{t("cashFlow")}</span>
                <span className="w-[72px]" aria-hidden />
              </div>
              {rows.map((tx) => (
                <MovementRow
                  key={tx.id}
                  tx={tx}
                  editing={editingId === tx.id}
                  onEdit={() => setEditingId(tx.id)}
                  onCancel={() => setEditingId(null)}
                  onDone={() => setEditingId(null)}
                />
              ))}
            </>
          )}
        </div>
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
    <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-accent/30 px-3 py-2.5">
      <div className="flex flex-col gap-1">
        <span className="text-[11px] font-medium text-muted-foreground">
          {t("currentPrice", { currency })}
        </span>
        <Input
          type={shouldHidePrivateNumbers ? "password" : "number"}
          inputMode="decimal"
          step="any"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-9 w-32 font-mono"
        />
      </div>
      <Button
        size="sm"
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

/** Renders one compact metric cell in the position summary grid. */
function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-card px-3.5 py-2.5">
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">{value}</div>
    </div>
  );
}

/** Renders one investment movement row with inline edit and delete controls. */
function MovementRow({
  tx,
  editing,
  onEdit,
  onCancel,
  onDone,
}: {
  tx: InvestmentTransaction;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const { investmentSides } = useLocaleLabels();
  const t = useTranslations("positionDialog");
  const tc = useTranslations("common");
  const update = useUpdateInvestmentTx();
  const del = useDeleteInvestmentTx();

  if (editing) {
    const lockedTicker: SelectedTicker = {
      tickerId: tx.tickerId,
      symbol: tx.ticker?.symbol ?? "",
      name: tx.ticker?.name ?? "",
      type: (tx.ticker?.type ?? "EQUITY") as SelectedTicker["type"],
      currency: tx.ticker?.currency,
    };
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold">{t("editMovement")}</p>
          <Button variant="ghost" size="icon" onClick={onCancel} aria-label={t("cancelEdit")}>
            <X />
          </Button>
        </div>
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

  const currency = tx.ticker?.currency ?? "USD";
  const isBuy = tx.side === "BUY";
  // Cash impact: a buy spends qty*price plus the fee; a sell brings in qty*price net of the fee.
  const total = tx.quantity * tx.price + (isBuy ? tx.fee : -tx.fee);

  return (
    <div className="grid grid-cols-[64px_1fr_auto_auto] items-center gap-3 border-b py-3 text-sm last:border-b-0">
      <span
        className={cn(
          "inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
          isBuy ? "bg-positive/10 text-positive" : "bg-negative/10 text-negative-ink",
        )}
      >
        {investmentSides[tx.side] ?? tx.side}
      </span>
      <span className="min-w-0">
        <span className="block font-mono text-xs tabular-nums">
          <PrivateNumber text={formatNumber(tx.quantity, 4)} /> ·{" "}
          <MoneyAmount value={tx.price} currency={currency} />
          {tx.fee ? (
            <>
              {" "}
              · {t("fee")} <MoneyAmount value={tx.fee} currency={currency} />
            </>
          ) : null}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {formatDate(tx.date)} · {tx.cashAccount?.name ?? t("noAccount")}
          {tx.note ? ` · ${tx.note}` : ""}
        </span>
      </span>
      <span
        className={cn(
          "text-right font-mono text-sm font-semibold tabular-nums",
          isBuy ? "text-negative-ink" : "text-positive",
        )}
      >
        {isBuy ? "−" : "+"}
        <MoneyAmount value={Math.abs(total)} currency={currency} />
      </span>
      <span className="flex items-center gap-1">
        <Button variant="ghost" size="icon" onClick={onEdit} aria-label={t("editMovement")}>
          <Pencil />
        </Button>
        <ConfirmDialog
          title={t("deleteTitle")}
          description={t("deleteDescription")}
          confirmLabel={tc("delete")}
          onConfirm={() =>
            del.mutate(tx.id, {
              onSuccess: () => toast.success(t("movementDeleted")),
              onError: (e) => toast.error(e.message),
            })
          }
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("deleteTitle")}>
              <Trash2 />
            </Button>
          }
        />
      </span>
    </div>
  );
}
