"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * The one action control a list row carries: a ⋯ button opening Edit and
 * Delete; Delete asks for confirmation first. The caller owns the edit dialog
 * (one per list, opened through `onEdit`).
 */
export function RowActions({
  name,
  onEdit,
  onDelete,
  deleteTitle,
  deleteDescription,
}: {
  name: string;
  onEdit?: () => void;
  onDelete?: () => void;
  deleteTitle?: string;
  deleteDescription?: string;
}) {
  const t = useTranslations("common");
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={t("actionsFor", { name })} />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-36">
          {onEdit ? (
            <DropdownMenuItem onClick={onEdit}>
              <Pencil />
              {t("edit")}
            </DropdownMenuItem>
          ) : null}
          {onDelete ? (
            <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
              <Trash2 />
              {t("delete")}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {onDelete ? (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={deleteTitle ?? t("deleteTitle", { name })}
          description={deleteDescription}
          confirmLabel={t("delete")}
          confirmVariant="destructive"
          onConfirm={onDelete}
        />
      ) : null}
    </>
  );
}
