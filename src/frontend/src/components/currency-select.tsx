"use client";

import { useTranslations } from "next-intl";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Currencies the app converts between (FX rates and base currency). */
export const CURRENCIES = ["EUR", "USD"] as const;

/**
 * Currency picker: a select over the supported currencies, never free text.
 * A record already stored in another currency keeps it as an option.
 */
export function CurrencySelect({
  id,
  value,
  onValueChange,
  className,
  disabled,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const t = useTranslations("settings");
  const names: Record<string, string> = { EUR: t("euro"), USD: t("usDollar") };
  const options = CURRENCIES.includes(value as (typeof CURRENCIES)[number]) ? [...CURRENCIES] : [...CURRENCIES, value];
  const items = Object.fromEntries(options.map((code) => [code, names[code] ? `${code} · ${names[code]}` : code]));
  return (
    <Select value={value} items={items} onValueChange={(next) => next && onValueChange(next)} disabled={disabled}>
      <SelectTrigger id={id} className={className} aria-label={ariaLabel}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((code) => (
            <SelectItem key={code} value={code}>
              {items[code]}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
