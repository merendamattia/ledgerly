"use client";

import { memo, useCallback, useEffect, useState, type ReactElement, type ReactNode } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Download, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useLocaleLabels } from "@/hooks/use-locale-labels";
import { useParseImport, useCommitImport, type ImportRow } from "@/hooks/use-import";
import { DatePicker } from "@/components/date-picker";

// Shared column template: a labeled stack on phones, an aligned grid from sm up.
const IMPORT_COLS =
  "sm:grid-cols-[112px_minmax(120px,1fr)_148px_110px_minmax(150px,1.6fr)_auto]";

/**
 * Renders one responsive import-preview cell with a mobile-only label.
 */
function Cell({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <span className="mb-1 block text-xs font-medium text-muted-foreground sm:hidden">
        {label}
      </span>
      {children}
    </div>
  );
}

/**
 * Renders one editable import preview row without forcing sibling rows to rerender.
 */
const ImportRowEditor = memo(function ImportRowEditor({
  row,
  index,
  onChange,
  onRemove,
}: {
  row: ImportRow;
  index: number;
  onChange: (index: number, patch: Partial<ImportRow>) => void;
  onRemove: (index: number) => void;
}) {
  const { directions } = useLocaleLabels();
  const t = useTranslations("importTransactions");
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-x-3 gap-y-2 border-b p-3 last:border-b-0 sm:grid sm:items-center sm:gap-2 sm:p-2",
        IMPORT_COLS,
      )}
    >
      <Cell label={t("type")}>
        <Select
          value={row.direction}
          items={directions}
          onValueChange={(v) => onChange(index, { direction: (v ?? "EXPENSE") as ImportRow["direction"] })}
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="EXPENSE">{directions.EXPENSE}</SelectItem>
            <SelectItem value="INCOME">{directions.INCOME}</SelectItem>
          </SelectContent>
        </Select>
      </Cell>
      <Cell label={t("category")}>
        <Input
          className="w-full"
          value={row.category ?? ""}
          onChange={(e) => onChange(index, { category: e.target.value || null })}
        />
      </Cell>
      <Cell label={t("date")}>
        <DatePicker
          className="w-full"
          value={row.date}
          onChange={(date) => onChange(index, { date })}
        />
      </Cell>
      <Cell label={t("amount")}>
        <Input
          type="number"
          step="0.01"
          className="w-full text-right"
          value={row.amount}
          onChange={(e) => onChange(index, { amount: Number(e.target.value) })}
        />
      </Cell>
      <Cell label={t("note")} className="col-span-2 sm:col-span-1">
        <Input
          className="w-full"
          value={row.note ?? ""}
          onChange={(e) => onChange(index, { note: e.target.value || null })}
        />
      </Cell>
      <div className="col-span-2 flex justify-end sm:col-span-1">
        <Button variant="ghost" size="icon" onClick={() => onRemove(index)} aria-label={t("removeRow")}>
          <Trash2 />
        </Button>
      </div>
    </div>
  );
});

/** Renders the Budjet transaction import dialog and editable preview table. */
export function ImportTransactionsDialog({
  trigger,
  open: openProp,
  onOpenChange,
  initialFile,
}: {
  trigger?: ReactElement;
  // Optional controlled mode: lets the Add drawer open this with a dropped file.
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  initialFile?: File | null;
}) {
  const t = useTranslations("importTransactions");
  const [openState, setOpenState] = useState(false);
  const isControlled = openProp !== undefined;
  const open = isControlled ? openProp : openState;
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [errors, setErrors] = useState<{ line: number; message: string }[]>([]);

  const { mutate: parseImport, isPending: isParsing } = useParseImport();
  const { mutate: commitImport, isPending: isCommitting } = useCommitImport();

  const reset = useCallback(() => {
    setRows(null);
    setErrors([]);
  }, []);

  const setOpen = useCallback(
    (o: boolean) => {
      if (!isControlled) setOpenState(o);
      onOpenChange?.(o);
      if (!o) reset();
    },
    [isControlled, onOpenChange, reset],
  );

  const parseFile = useCallback(
    (file: File) => {
      parseImport(file, {
        onSuccess: (res) => {
          setRows(res.rows);
          setErrors(res.errors);
        },
        onError: (err) => toast.error(err.message),
      });
    },
    [parseImport],
  );

  // Controlled open with a preloaded file (handed off from the Add drawer).
  useEffect(() => {
    if (open && initialFile) parseFile(initialFile);
  }, [open, initialFile, parseFile]);

  /** Parses the selected import file into editable preview rows. */
  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    parseFile(file);
  }

  const update = useCallback((index: number, patch: Partial<ImportRow>) => {
    setRows((prev) => (prev ? prev.map((r, i) => (i === index ? { ...r, ...patch } : r)) : prev));
  }, []);

  const remove = useCallback((index: number) => {
    setRows((prev) => (prev ? prev.filter((_, i) => i !== index) : prev));
  }, []);

  /** Commits the reviewed import rows and closes the dialog on success. */
  function confirm() {
    if (!rows || rows.length === 0) return;
    commitImport(rows, {
      onSuccess: (res) => {
        toast.success(
          t("imported", {
            imported: res.imported,
            skipped: res.skipped,
            created: res.createdCategories ?? 0,
          }),
        );
        setOpen(false);
        reset();
      },
      onError: (err) => toast.error(err.message),
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!isControlled ? (
        <DialogTrigger
          render={
            trigger ?? (
              <Button variant="outline">
                <Download data-icon="inline-start" />
                {t("import")}
              </Button>
            )
          }
        />
      ) : null}
      <DialogContent className="sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        {!rows ? (
          <div className="flex flex-col gap-3 py-4">
            <Input
              type="file"
              accept=".csv,text/csv"
              onChange={onFile}
              disabled={isParsing}
            />
            {isParsing && <p className="text-sm text-muted-foreground">{t("parsing")}</p>}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">
                {t("rowCount", { count: rows.length })}
                {errors.length > 0 ? ` · ${t("skipped", { count: errors.length })}` : ""}
              </p>
              <Button variant="ghost" size="sm" onClick={reset}>
                {t("chooseAnother")}
              </Button>
            </div>
            {errors.length > 0 && (
              <div className="max-h-24 overflow-y-auto rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
                {errors.map((e, i) => (
                  <div key={i}>
                    {t("line", { line: e.line })}: {e.message}
                  </div>
                ))}
              </div>
            )}
            <div className="max-h-[55vh] overflow-y-auto rounded-md border">
              <div
                className={cn(
                  "sticky top-0 z-10 hidden gap-2 border-b bg-popover px-2 py-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase sm:grid sm:items-center",
                  IMPORT_COLS,
                )}
              >
                <span>{t("type")}</span>
                <span>{t("category")}</span>
                <span>{t("date")}</span>
                <span className="text-right">{t("amount")}</span>
                <span>{t("note")}</span>
                <span />
              </div>
              {rows.map((row, i) => (
                <ImportRowEditor
                  key={i}
                  row={row}
                  index={i}
                  onChange={update}
                  onRemove={remove}
                />
              ))}
            </div>
          </div>
        )}

        {rows ? (
          <DialogFooter>
            <Button onClick={confirm} disabled={isCommitting || rows.length === 0}>
              {isCommitting ? t("importing") : t("importCount", { count: rows.length })}
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
