"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import { AppLogo } from "@/components/app-logo";
import { AREAS, ChoiceField, type Area, type Level } from "@/components/mcp-settings";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useOAuthClient } from "@/hooks/use-mcp-tokens";
import { authClient } from "@/lib/auth-client";

const hostOf = (uri: string | null) => {
  try {
    return uri ? new URL(uri).host : "";
  } catch {
    return uri ?? "";
  }
};

/**
 * OAuth consent for an MCP client (Claude, …). The backend sends the signed-in user here with the
 * signed authorization query; the user narrows what was requested per area, and the answer goes back
 * through Better Auth (the client plugin attaches the signed query), which redirects to the client.
 */
function ConsentForm() {
  const t = useTranslations("oauthConsent");
  const tm = useTranslations("mcp");
  const params = useSearchParams();
  const clientId = params.get("client_id");
  const requested = new Set((params.get("scope") ?? "").split(" ").filter(Boolean));
  const client = useOAuthClient(clientId);
  // Only what the app asked for can be granted; read is offered only when it was requested too.
  const offered = (area: Area): Level[] => [
    "none",
    ...(requested.has(`${area}:read`) ? (["read"] as const) : []),
    ...(requested.has(`${area}:write`) ? (["write"] as const) : []),
  ];
  const [levels, setLevels] = useState<Record<Area, Level>>(() =>
    Object.fromEntries(AREAS.map((area) => [area, offered(area).includes("read") ? "read" : "none"])) as Record<Area, Level>,
  );
  const [deletions, setDeletions] = useState<"no" | "yes">("no");
  const [pending, setPending] = useState<"allow" | "deny" | null>(null);
  const [failed, setFailed] = useState(false);

  if (!clientId) {
    return (
      <Alert>
        <AlertDescription>{t("missing")}</AlertDescription>
      </Alert>
    );
  }

  const name = client.data?.client_name || t("unknownApp");
  const areaScopes = AREAS.flatMap((area) => (levels[area] === "none" ? [] : [`${area}:${levels[area]}`]));
  const canDelete = requested.has("delete") && areaScopes.some((scope) => scope.endsWith(":write"));

  async function answer(accept: boolean) {
    setPending(accept ? "allow" : "deny");
    setFailed(false);
    const scope = [
      ...areaScopes,
      ...(canDelete && deletions === "yes" ? ["delete"] : []),
      ...(requested.has("offline_access") ? ["offline_access"] : []),
    ].join(" ");
    const { data, error } = await authClient.$fetch<{ url?: string; redirect_uri?: string }>("/oauth2/consent", {
      method: "POST",
      body: accept ? { accept, scope } : { accept },
    });
    const next = data?.url ?? data?.redirect_uri;
    if (error || !next) {
      setPending(null);
      setFailed(true);
      return;
    }
    window.location.assign(next);
  }

  const levelLabels: Record<Level, string> = { none: tm("levelNone"), read: tm("levelRead"), write: tm("levelWrite") };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">
          {client.isPending ? <Skeleton className="h-8 w-64" /> : t("title", { name })}
        </CardTitle>
        <CardDescription>{t("description", { name })}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <p className="text-xs text-muted-foreground">{t("selfReported", { host: hostOf(params.get("redirect_uri")) })}</p>
        <FieldGroup>
          {AREAS.map((area) =>
            offered(area).length > 1 ? (
              <ChoiceField
                key={area}
                id={`consent-${area}`}
                label={tm(`area.${area}`)}
                help={tm(`areaHelp.${area}`)}
                value={levels[area]}
                items={Object.fromEntries(offered(area).map((level) => [level, levelLabels[level]])) as Record<Level, string>}
                onChange={(level) => setLevels((current) => ({ ...current, [area]: level }))}
              />
            ) : null,
          )}
          {requested.has("delete") ? (
            <ChoiceField
              id="consent-deletions"
              label={tm("deletions")}
              help={tm("deletionsHelp")}
              value={canDelete ? deletions : "no"}
              items={{ no: tm("deletionsNo"), yes: tm("deletionsYes") }}
              onChange={setDeletions}
            />
          ) : null}
        </FieldGroup>
        {failed ? (
          <Alert variant="destructive">
            <AlertDescription>{t("failed")}</AlertDescription>
          </Alert>
        ) : null}
        {areaScopes.length === 0 ? <p className="text-sm text-muted-foreground">{t("noAccess")}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={pending !== null} onClick={() => void answer(false)}>
            {pending === "deny" ? <Spinner data-icon="inline-start" /> : <X data-icon="inline-start" />}
            {t("deny")}
          </Button>
          <Button type="button" disabled={pending !== null || areaScopes.length === 0} onClick={() => void answer(true)}>
            {pending === "allow" ? <Spinner data-icon="inline-start" /> : <Check data-icon="inline-start" />}
            {t("allow")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function OAuthConsentPage() {
  return (
    <main className="relative flex min-h-svh items-center justify-center overflow-hidden p-4 sm:p-8">
      <div className="pointer-events-none absolute -top-40 -right-32 size-[34rem] rounded-full bg-primary/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-48 -left-32 size-[30rem] rounded-full bg-positive/15 blur-3xl" />
      <section className="relative w-full max-w-lg">
        <AppLogo className="mb-8" />
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <ConsentForm />
        </Suspense>
      </section>
    </main>
  );
}
