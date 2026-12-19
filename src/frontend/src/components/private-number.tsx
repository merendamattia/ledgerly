"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { usePrivacyMode } from "@/components/privacy-mode";
import { useCallback, useMemo } from "react";

export const PRIVATE_NUMBER_PLACEHOLDER = "••••••";
export const PRIVATE_COMPACT_PLACEHOLDER = "••••";

/** Renders sensitive numeric text with privacy-mode masking support. */
export function PrivateNumber({
  text,
  placeholder = PRIVATE_NUMBER_PLACEHOLDER,
  className,
}: {
  text: string;
  placeholder?: string;
  className?: string;
}) {
  const t = useTranslations("common");
  const { shouldHidePrivateNumbers } = usePrivacyMode();

  return (
    <span
      className={cn(
        "tabular-nums",
        shouldHidePrivateNumbers && "select-none blur-[3px]",
        className,
      )}
      role={shouldHidePrivateNumbers ? "img" : undefined}
      aria-label={shouldHidePrivateNumbers ? t("hiddenAmount") : undefined}
      suppressHydrationWarning
    >
      {shouldHidePrivateNumbers ? placeholder : text}
    </span>
  );
}

/** Returns helpers for formatting sensitive text under the current privacy mode. */
export function usePrivateNumberFormatter() {
  const { shouldHidePrivateNumbers } = usePrivacyMode();
  const privateText = useCallback(
    (text: string, placeholder = PRIVATE_NUMBER_PLACEHOLDER) =>
      shouldHidePrivateNumbers ? placeholder : text,
    [shouldHidePrivateNumbers],
  );

  return useMemo(
    () => ({
      shouldHidePrivateNumbers,
      privateText,
    }),
    [shouldHidePrivateNumbers, privateText],
  );
}
