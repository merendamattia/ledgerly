"use client";

import { useId, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CalendarIcon } from "lucide-react";
import { enGB, it } from "react-day-picker/locale";
import { Calendar } from "@/components/ui/calendar";
import { INPUT_CLASS } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDate, toDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Local calendar day → "2026-12-05". */
function toDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Date field: an input-styled button opening the shadcn Calendar in a popover. Same contract as
 * `<input type="date">`: `value`/`min`/`max` are "YYYY-MM-DD" strings and `required` still blocks
 * form submission (a hidden input carries the constraint).
 */
export function DatePicker({
  value,
  onChange,
  id,
  min,
  max,
  required,
  disabled,
  prefix,
  className,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  /** Short label inside the field, before the date (e.g. "Da"). */
  prefix?: ReactNode;
  className?: string;
  "aria-label"?: string;
}) {
  const t = useTranslations("common");
  const locale = useLocale() === "it" ? it : enGB;
  const [open, setOpen] = useState(false);
  const valueId = useId();
  const selected = value ? toDate(value) : undefined;
  const from = min ? toDate(min) : undefined;
  const to = max ? toDate(max) : undefined;
  // The month/year dropdowns span a wide range and always include the stored date.
  const year = new Date().getFullYear();
  const startMonth = new Date(Math.min(from?.getFullYear() ?? 1950, selected?.getFullYear() ?? 1950, 1950), 0);
  const endMonth = to ?? new Date(Math.max(selected?.getFullYear() ?? year, year + 50), 11);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className={cn("relative min-w-0", className)}>
        <PopoverTrigger
          id={id}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          // The label names the field; the chosen date is read out as its description.
          aria-describedby={valueId}
          className={cn(INPUT_CLASS, "flex items-center gap-2 text-left")}
        >
          <CalendarIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          {prefix ? <span className="shrink-0 text-muted-foreground">{prefix}</span> : null}
          <span id={valueId} className={cn("truncate tabular-nums", !selected && "text-muted-foreground")}>
            {selected ? formatDate(selected) : t("pickDate")}
          </span>
        </PopoverTrigger>
        {/* Keeps native `required` validation; focus goes back to the trigger. */}
        <input
          tabIndex={-1}
          aria-hidden
          required={required}
          disabled={disabled}
          value={value}
          onChange={() => undefined}
          onFocus={() => document.getElementById(id ?? "")?.focus()}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0"
        />
      </div>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          locale={locale}
          captionLayout="dropdown"
          selected={selected}
          defaultMonth={selected ?? to}
          startMonth={startMonth}
          endMonth={endMonth}
          disabled={[...(from ? [{ before: from }] : []), ...(to ? [{ after: to }] : [])]}
          // Optional fields clear by picking the selected day again; required ones can't be emptied.
          required={required}
          onSelect={(date: Date | undefined) => {
            if (!date && required) return;
            onChange(date ? toDay(date) : "");
            setOpen(false);
          }}
          autoFocus
        />
      </PopoverContent>
    </Popover>
  );
}
