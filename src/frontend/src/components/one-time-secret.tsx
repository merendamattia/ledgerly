"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Copy, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** A labelled value with a Copy button (links, tokens, commands). */
export function CopyableValue({ label, value, success }: { label: string; value: string; success: string }) {
  const t = useTranslations("advanced");
  const [copied, setCopied] = useState(false);

  async function copyValue() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(success);
    } catch {
      toast.error(t("copyFailed"));
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/35 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <code className="mt-1 block break-all font-mono text-xs leading-5">{value}</code>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => void copyValue()} className="shrink-0 self-start sm:self-auto">
        <Copy data-icon="inline-start" />
        {copied ? t("copied") : t("copy")}
      </Button>
    </div>
  );
}

/** A secret shown once, right after it is created or rotated. */
export function OneTimeSecret({
  secret,
  label,
  description,
  onDismiss,
  children,
}: {
  secret: string;
  label: string;
  description: string;
  onDismiss: () => void;
  /** Extra copyable values derived from the secret (e.g. a ready-made command). */
  children?: ReactNode;
}) {
  const t = useTranslations("advanced");
  return (
    <Alert className="border-positive/40 bg-accent">
      <ShieldCheck />
      <AlertTitle>{t("saveTokenTitle")}</AlertTitle>
      <AlertDescription className="flex flex-col gap-3">
        <p>{description}</p>
        <CopyableValue label={label} value={secret} success={t("tokenCopied")} />
        {children}
        <Button type="button" size="sm" variant="outline" onClick={onDismiss} className="self-start">
          {t("savedToken")}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
