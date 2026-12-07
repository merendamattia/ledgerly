"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Bot, KeyRound, Plus, RotateCw, Trash2, Unplug } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CopyableValue, OneTimeSecret } from "@/components/one-time-secret";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  useCreateMcpToken,
  useMcpTokens,
  useOAuthApps,
  useRevokeMcpToken,
  useRevokeOAuthApp,
  useRotateMcpToken,
  type CreateMcpTokenInput,
  type McpToken,
  type OAuthApp,
} from "@/hooks/use-mcp-tokens";
import { useSettings, useUpdateSettings } from "@/hooks/use-settings";
import { API_BASE_URL } from "@/lib/api-client";
import { formatDate } from "@/lib/format";

export const AREAS = ["activity", "wealth", "insights"] as const;
export type Area = (typeof AREAS)[number];
export type Level = "none" | "read" | "write";
const EXPIRY_DAYS = [7, 30, 90, 365] as const;
const ENDPOINT = `${API_BASE_URL}/api/mcp`;

/** A labelled Select whose trigger shows the option label (Base UI needs `items`). */
export function ChoiceField<T extends string>({
  id,
  label,
  help,
  value,
  items,
  onChange,
}: {
  id: string;
  label: string;
  help?: string;
  value: T;
  items: Record<T, string>;
  onChange: (value: T) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} items={items} onValueChange={(next) => next && onChange(next as T)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {(Object.keys(items) as T[]).map((key) => (
              <SelectItem key={key} value={key}>
                {items[key]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {help ? <FieldDescription>{help}</FieldDescription> : null}
    </Field>
  );
}

const LEVELS: Level[] = ["none", "read", "write"];

/** The scopes chosen per area, plus "delete" when asked for and some area can write. */
export function scopesOf(levels: Record<Area, Level>, deletions: "no" | "yes") {
  const areaScopes = AREAS.flatMap((area) => (levels[area] === "none" ? [] : [`${area}:${levels[area]}` as const]));
  const canDelete = areaScopes.some((scope) => scope.endsWith(":write"));
  return [...areaScopes, ...(canDelete && deletions === "yes" ? (["delete"] as const) : [])];
}

/**
 * One level picker per area, then Deletions: the new-token dialog and the OAuth consent page.
 * `offered` limits an area's levels (consent offers only what the app asked for); an area with
 * nothing but "none" is left out, and Deletions shows only when `onDeletionsChange` is given.
 */
export function ScopeFields({
  idPrefix,
  levels,
  onLevelsChange,
  deletions,
  onDeletionsChange,
  offered = () => LEVELS,
}: {
  idPrefix: string;
  levels: Record<Area, Level>;
  onLevelsChange: (levels: Record<Area, Level>) => void;
  deletions: "no" | "yes";
  onDeletionsChange?: (deletions: "no" | "yes") => void;
  offered?: (area: Area) => Level[];
}) {
  const t = useTranslations("mcp");
  const labels: Record<Level, string> = { none: t("levelNone"), read: t("levelRead"), write: t("levelWrite") };
  const canDelete = AREAS.some((area) => levels[area] === "write");
  return (
    <>
      {AREAS.map((area) => {
        const levelsHere = offered(area);
        return levelsHere.length > 1 ? (
          <ChoiceField
            key={area}
            id={`${idPrefix}-${area}`}
            label={t(`area.${area}`)}
            help={t(`areaHelp.${area}`)}
            value={levels[area]}
            items={Object.fromEntries(levelsHere.map((level) => [level, labels[level]])) as Record<Level, string>}
            onChange={(level) => onLevelsChange({ ...levels, [area]: level })}
          />
        ) : null;
      })}
      {onDeletionsChange ? (
        <ChoiceField
          id={`${idPrefix}-deletions`}
          label={t("deletions")}
          help={t("deletionsHelp")}
          value={canDelete ? deletions : "no"}
          items={{ no: t("deletionsNo"), yes: t("deletionsYes") }}
          onChange={onDeletionsChange}
        />
      ) : null}
    </>
  );
}

function NewTokenDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (secret: string) => void;
}) {
  const t = useTranslations("mcp");
  const create = useCreateMcpToken();
  const [name, setName] = useState("Claude Code");
  const [levels, setLevels] = useState<Record<Area, Level>>({ activity: "read", wealth: "read", insights: "read" });
  const [deletions, setDeletions] = useState<"no" | "yes">("no");
  const [expiry, setExpiry] = useState<"7" | "30" | "90" | "365">("30");
  const expiryItems = Object.fromEntries(EXPIRY_DAYS.map((d) => [String(d), t("days", { count: d })])) as Record<
    typeof expiry,
    string
  >;
  const scopes = scopesOf(levels, deletions);
  const canCreate = name.trim().length > 0 && scopes.some((scope) => scope !== "delete") && !create.isPending;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canCreate) return;
    try {
      const result = await create.mutateAsync({
        name: name.trim(),
        scopes,
        expiresInDays: Number(expiry) as CreateMcpTokenInput["expiresInDays"],
      });
      onCreated(result.token);
      onOpenChange(false);
      toast.success(t("tokenCreated"));
    } catch (error) {
      toast.error(t("requestFailed"), { description: (error as Error).message });
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>{t("newTokenTitle")}</DialogTitle>
            <DialogDescription>{t("newTokenDescription")}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="mcp-token-name">{t("name")}</FieldLabel>
              <Input id="mcp-token-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} required />
            </Field>
            <ScopeFields
              idPrefix="mcp-area"
              levels={levels}
              onLevelsChange={setLevels}
              deletions={deletions}
              onDeletionsChange={setDeletions}
            />
            <ChoiceField id="mcp-expiry" label={t("expiry")} value={expiry} items={expiryItems} onChange={setExpiry} />
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={!canCreate}>
              {create.isPending ? <Spinner data-icon="inline-start" /> : <KeyRound data-icon="inline-start" />}
              {t("create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One badge per area the scopes reach (with its level), plus Deletions. */
function ScopeBadges({ scopes }: { scopes: readonly string[] }) {
  const t = useTranslations("mcp");
  return (
    <div className="flex flex-wrap gap-1.5">
      {AREAS.map((area) => {
        const level = scopes.includes(`${area}:write`) ? "write" : scopes.includes(`${area}:read`) ? "read" : null;
        return level ? (
          <Badge key={area} variant="secondary">
            {t(`area.${area}`)} · {t(level === "write" ? "levelWrite" : "levelRead")}
          </Badge>
        ) : null;
      })}
      {scopes.includes("delete") ? <Badge variant="outline">{t("deletions")}</Badge> : null}
    </div>
  );
}

/** The host of a client-reported URL, or the text itself when it isn't one. */
export const hostOf = (uri: string | null) => {
  try {
    return uri ? new URL(uri).host : "";
  } catch {
    return uri ?? "";
  }
};

/** An app connected through OAuth; disconnecting it ends its consent and every token at once. */
function OAuthAppRow({ app }: { app: OAuthApp }) {
  const t = useTranslations("mcp");
  const revoke = useRevokeOAuthApp();

  async function disconnect() {
    try {
      await revoke.mutateAsync(app.clientId);
      toast.success(t("appRevoked"));
    } catch {
      toast.error(t("requestFailed"));
    }
  }

  return (
    <li className="flex flex-col gap-3 rounded-lg border bg-muted/35 p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-medium">{app.name}</span>
          <Badge variant="secondary">OAuth</Badge>
        </div>
        <ScopeBadges scopes={app.scopes} />
        <p className="text-xs text-muted-foreground">
          {app.redirectUris.map(hostOf).join(", ")}
          {app.authorizedAt ? ` · ${t("authorizedOn", { date: formatDate(app.authorizedAt) })}` : null}
          {app.lastTokenAt ? ` · ${t("lastUsed", { date: formatDate(app.lastTokenAt) })}` : null}
        </p>
      </div>
      <ConfirmDialog
        title={t("disconnectTitle", { name: app.name })}
        description={t("disconnectDescription")}
        confirmLabel={t("disconnect")}
        onConfirm={() => void disconnect()}
        trigger={
          <Button type="button" variant="destructive" size="sm" disabled={revoke.isPending} className="shrink-0">
            <Unplug data-icon="inline-start" />
            {t("disconnect")}
          </Button>
        }
      />
    </li>
  );
}

function TokenRow({ token, onRotated }: { token: McpToken; onRotated: (secret: string) => void }) {
  const t = useTranslations("mcp");
  const rotate = useRotateMcpToken();
  const revoke = useRevokeMcpToken();
  const expired = token.expired;
  const pending = rotate.isPending || revoke.isPending;

  async function rotateToken() {
    try {
      onRotated((await rotate.mutateAsync(token.id)).token);
      toast.success(t("tokenRotated"));
    } catch {
      toast.error(t("requestFailed"));
    }
  }

  async function revokeToken() {
    try {
      await revoke.mutateAsync(token.id);
      toast.success(t("tokenRevoked"));
    } catch {
      toast.error(t("requestFailed"));
    }
  }

  return (
    <li className="flex flex-col gap-3 rounded-lg border bg-muted/35 p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-medium">{token.name}</span>
          <Badge variant={expired ? "destructive" : "default"}>{expired ? t("expired") : t("active")}</Badge>
        </div>
        <ScopeBadges scopes={token.scopes} />
        <p className="text-xs text-muted-foreground">
          <code className="font-mono">
            {token.prefix}…{token.suffix}
          </code>
          {" · "}
          {t(expired ? "expiredOn" : "expiresOn", { date: formatDate(token.expiresAt) })}
          {" · "}
          {token.lastUsedAt ? t("lastUsed", { date: formatDate(token.lastUsedAt) }) : t("neverUsed")}
          {token.client ? ` · ${t("clientLabel", { client: token.client })}` : null}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <ConfirmDialog
          title={t("rotateTitle")}
          description={t("rotateDescription")}
          confirmLabel={t("rotate")}
          onConfirm={() => void rotateToken()}
          trigger={
            <Button type="button" variant="outline" size="sm" disabled={pending}>
              <RotateCw data-icon="inline-start" />
              {t("rotate")}
            </Button>
          }
        />
        <ConfirmDialog
          title={t("revokeTitle")}
          description={t("revokeDescription")}
          confirmLabel={t("revoke")}
          onConfirm={() => void revokeToken()}
          trigger={
            <Button type="button" variant="destructive" size="sm" disabled={pending}>
              <Trash2 data-icon="inline-start" />
              {t("revoke")}
            </Button>
          }
        />
      </div>
    </li>
  );
}

/** MCP page, top: the master switch, the endpoint, the scoped expiring tokens, then the OAuth apps. */
export function McpSettings() {
  const t = useTranslations("mcp");
  const settings = useSettings();
  const updateSettings = useUpdateSettings();
  const tokens = useMcpTokens();
  const apps = useOAuthApps();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const enabled = settings.data?.mcpEnabled ?? false;

  async function toggle() {
    try {
      await updateSettings.mutateAsync({ mcpEnabled: !enabled });
      toast.success(t(enabled ? "disabledToast" : "enabledToast"));
    } catch {
      toast.error(t("requestFailed"));
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {settings.isPending ? <Skeleton className="h-16 w-full" /> : null}
          {settings.data ? (
            <div className="flex flex-col gap-3 rounded-lg border bg-muted/35 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <Badge variant={enabled ? "default" : "secondary"}>{enabled ? t("enabled") : t("disabled")}</Badge>
                <p className="mt-2 text-sm text-muted-foreground">{t("switchHelp")}</p>
              </div>
              <Button
                type="button"
                variant={enabled ? "destructive" : "default"}
                disabled={updateSettings.isPending}
                onClick={() => void toggle()}
                className="shrink-0"
              >
                {updateSettings.isPending ? <Spinner data-icon="inline-start" /> : <Bot data-icon="inline-start" />}
                {enabled ? t("disable") : t("enable")}
              </Button>
            </div>
          ) : null}

          <CopyableValue label={t("endpoint")} value={ENDPOINT} success={t("endpointCopied")} />

          {secret ? (
            <OneTimeSecret secret={secret} label={t("secretLabel")} description={t("secretDescription")} onDismiss={() => setSecret(null)}>
              <CopyableValue
                label={t("claudeCommand")}
                value={`claude mcp add --transport http ledgerly ${ENDPOINT} --header "Authorization: Bearer ${secret}"`}
                success={t("commandCopied")}
              />
            </OneTimeSecret>
          ) : null}

          {tokens.isError ? (
            <Alert variant="destructive">
              <AlertDescription>{t("requestFailed")}</AlertDescription>
            </Alert>
          ) : null}
          {tokens.isPending ? <Skeleton className="h-20 w-full" /> : null}
          {tokens.data && tokens.data.tokens.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {tokens.data.tokens.map((token) => (
                <TokenRow key={token.id} token={token} onRotated={setSecret} />
              ))}
            </ul>
          ) : null}
          {tokens.data && tokens.data.tokens.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noTokens")}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(true)}>
              <Plus data-icon="inline-start" />
              {t("newToken")}
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("oauthTitle")}</CardTitle>
          <CardDescription>{t("oauthDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {apps.isPending ? <Skeleton className="h-16 w-full" /> : null}
          {apps.data && apps.data.apps.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {apps.data.apps.map((app) => (
                <OAuthAppRow key={app.clientId} app={app} />
              ))}
            </ul>
          ) : null}
          {apps.data && apps.data.apps.length === 0 ? <p className="text-sm text-muted-foreground">{t("noApps")}</p> : null}
        </CardContent>
      </Card>
      <NewTokenDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreated={setSecret} />
    </>
  );
}
