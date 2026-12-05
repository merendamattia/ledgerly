"use client";

import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  EMBEDDED_FORM_CLASS,
  InvestmentMovementForm,
  type MovementValues,
} from "@/components/add-transaction-dialog";
import type { SelectedTicker } from "@/components/ticker-search";
import {
  useUpdateInvestmentTx,
  useDeleteInvestmentTx,
  type InvestmentTransaction,
} from "@/hooks/use-investments";
import { useLocaleLabels } from "@/hooks/use-locale-labels";

/** Renders the view/edit/delete dialog for a single investment movement. */
export function InvestmentTxDialog({
  tx,
  open,
  onOpenChange,
}: {
  tx: InvestmentTransaction | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("positionDialog");
  const tc = useTranslations("common");
  const update = useUpdateInvestmentTx();
  const del = useDeleteInvestmentTx();
  const { investmentSides } = useLocaleLabels();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {tx ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {investmentSides[tx.side]} {tx.ticker?.symbol ?? ""}
              </DialogTitle>
              <div className="flex items-center justify-between gap-3">
                <DialogDescription>{t("editOrDelete")}</DialogDescription>
                <ConfirmDialog
                  title={t("deleteTitle")}
                  description={t("deleteDescription")}
                  confirmLabel={tc("delete")}
                  onConfirm={() =>
                    del.mutate(tx.id, {
                      onSuccess: () => {
                        toast.success(t("movementDeleted"));
                        onOpenChange(false);
                      },
                      onError: (e) => toast.error(e.message),
                    })
                  }
                  trigger={
                    <Button variant="ghost" size="sm" className="-my-1 shrink-0 text-negative-ink">
                      <Trash2 data-icon="inline-start" />
                      {tc("delete")}
                    </Button>
                  }
                />
              </div>
            </DialogHeader>
            <div className={EMBEDDED_FORM_CLASS}>
              <InvestmentMovementForm
                lockedTicker={tickerOf(tx)}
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
                        onOpenChange(false);
                      },
                      onError: (err) => toast.error(err.message),
                    },
                  )
                }
              />
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Converts an investment transaction's ticker relation into the picker shape. */
function tickerOf(tx: InvestmentTransaction): SelectedTicker {
  return {
    tickerId: tx.tickerId,
    symbol: tx.ticker?.symbol ?? "",
    name: tx.ticker?.name ?? "",
    type: (tx.ticker?.type ?? "EQUITY") as SelectedTicker["type"],
    currency: tx.ticker?.currency,
  };
}
