"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { KeyRound, ListFilter, RefreshCw } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FilterChoice } from "@/components/filter-choice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { McpSettings } from "@/components/mcp-settings";
import { useMcpLogs, useMcpTokens, type McpLogEntry, type McpLogFilters } from "@/hooks/use-mcp-tokens";
import { formatDate, formatDateTime, formatTime } from "@/lib/format";

const PAGE = 50;
type Outcome = "all" | "ok" | "error" | "denied";

function OutcomeBadge({ outcome }: { outcome: string }) {
  const t = useTranslations("mcpLogs");
  const variant = outcome === "ok" ? "secondary" : outcome === "denied" ? "outline" : "destructive";
  return <Badge variant={variant}>{t(`outcome.${outcome as "ok" | "error" | "denied"}`)}</Badge>;
}

const client = (row: McpLogEntry) => [row.clientName, row.clientVersion].filter(Boolean).join(" ") || "—";
// The last X-Forwarded-For hop is the one the reverse proxy appended (earlier hops are client-supplied),
// the same address the backend rate-limits on; both raw values stay in the detail view.
const callerIp = (row: McpLogEntry) => row.forwardedFor?.split(",").at(-1)?.trim() || row.ip || "—";

/** Every field of one audit row, arguments included. */
function LogDetail({ entry, onClose }: { entry: McpLogEntry | null; onClose: () => void }) {
  const t = useTranslations("mcpLogs");
  if (!entry) return null;
  const rows: [string, string | number | null][] = [
    [t("time"), `${formatDateTime(entry.createdAt, { seconds: true })} · ${entry.createdAt}`],
    [t("token"), entry.tokenName ? (entry.tokenPrefix ? `${entry.tokenName} (${entry.tokenPrefix}…)` : entry.tokenName) : "—"],
    [t("authMethod"), t(entry.authMethod === "oauth" ? "authOauth" : "authToken")],
    [t("oauthClientId"), entry.oauthClientId],
    [t("client"), client(entry)],
    [t("method"), entry.method],
    [t("tool"), entry.toolName],
    [t("scope"), entry.area ? `${entry.area} · ${entry.level}` : null],
    [t("httpStatus"), entry.httpStatus],
    [t("duration"), `${entry.durationMs} ms`],
    [t("responseSize"), entry.responseBytes == null ? null : `${entry.responseBytes} B`],
    [t("error"), entry.error],
    [t("ip"), entry.ip],
    [t("forwardedFor"), entry.forwardedFor],
    [t("userAgent"), entry.userAgent],
    [t("origin"), entry.origin],
    [t("protocolVersion"), entry.protocolVersion],
    [t("rpcId"), entry.rpcId],
  ];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {entry.toolName ?? entry.method}
            <OutcomeBadge outcome={entry.outcome} />
          </DialogTitle>
        </DialogHeader>
        <dl className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
          {rows
            .filter(([, value]) => value !== null && value !== "")
            .map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="min-w-0 font-mono text-xs leading-5 break-all">{value}</dd>
              </div>
            ))}
        </dl>
        {entry.arguments != null ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-sm text-muted-foreground">{t("arguments")}</p>
            <pre className="max-h-64 overflow-auto rounded-lg border bg-muted/35 p-3 font-mono text-xs leading-5">
              {JSON.stringify(entry.arguments, null, 2)}
            </pre>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** MCP: switch, tokens and OAuth apps, then the audit trail of every message, refused ones included. */
export default function McpPage() {
  const t = useTranslations("mcpLogs");
  const tf = useTranslations("filters");
  const tokens = useMcpTokens();
  const [tokenId, setTokenId] = useState("all");
  const [outcome, setOutcome] = useState<Outcome>("all");
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<McpLogEntry | null>(null);
  const filters: McpLogFilters = {
    limit,
    tokenId: tokenId === "all" ? undefined : tokenId,
    outcome: outcome === "all" ? undefined : outcome,
  };
  const logs = useMcpLogs(filters);
  const items = logs.data?.items;

  const columns: Column<McpLogEntry>[] = [
    {
      header: t("time"),
      // Date over time on a phone, one line from md up.
      cell: (row) => (
        <span className="flex flex-col whitespace-nowrap tabular-nums md:flex-row md:gap-1">
          <span>{formatDate(row.createdAt)},</span>
          <span>{formatTime(row.createdAt, { seconds: true })}</span>
        </span>
      ),
    },
    {
      header: t("request"),
      cell: (row) => (
        <Button
          variant="table"
          size={null}
          aria-haspopup="dialog"
          className="flex w-full flex-col items-start font-normal whitespace-normal [overflow-wrap:anywhere]"
        >
          <span className="font-medium">{row.toolName ?? row.method}</span>
          {row.toolName ? <span className="text-xs text-muted-foreground">{row.method}</span> : null}
        </Button>
      ),
    },
    { header: t("outcomeLabel"), cell: (row) => <OutcomeBadge outcome={row.outcome} /> },
    { header: t("token"), cell: (row) => row.tokenName ?? "—", className: "hidden md:table-cell" },
    { header: t("client"), cell: client, className: "hidden lg:table-cell" },
    { header: t("ip"), cell: (row) => <span className="font-mono text-xs">{callerIp(row)}</span>, className: "hidden md:table-cell" },
    {
      header: t("duration"),
      align: "right",
      cell: (row) => <span className="font-mono text-xs tabular-nums">{row.durationMs} ms</span>,
      className: "hidden sm:table-cell",
    },
  ];

  const tokenOptions = [
    { value: "all", label: t("allTokens") },
    ...(tokens.data?.tokens ?? []).map((token) => ({ value: token.id, label: token.name })),
  ];

  return (
    <div className="flex flex-col gap-3 md:gap-4">
      <McpSettings />
      <Card>
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2 max-sm:[&_[data-slot=button-group-text]]:px-1.5 max-[360px]:[&_[data-slot=button-group-text]:first-child>span]:sr-only">
            <FilterChoice
              id="token"
              className="min-w-0"
              label={t("token")}
              icon={<KeyRound />}
              value={tokenId}
              onValueChange={(next) => {
                setTokenId(next);
                setLimit(PAGE);
              }}
              options={tokenOptions}
            />
            <FilterChoice
              id="outcome"
              className="min-w-0"
              label={tf("status")}
              icon={<ListFilter />}
              value={outcome}
              onValueChange={(next) => {
                setOutcome(next);
                setLimit(PAGE);
              }}
              options={[
                { value: "all", label: t("allOutcomes") },
                { value: "ok", label: t("outcome.ok") },
                { value: "error", label: t("outcome.error") },
                { value: "denied", label: t("outcome.denied") },
              ]}
            />
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="ms-auto"
              aria-label={t("refresh")}
              aria-busy={logs.isFetching}
              disabled={logs.isFetching}
              onClick={() => void logs.refetch()}
            >
              {logs.isFetching ? <Spinner aria-hidden /> : <RefreshCw aria-hidden />}
            </Button>
          </div>
          <span role="status" className="sr-only">
            {logs.isFetching ? t("loading") : logs.isSuccess ? t("loaded") : null}
          </span>
          {logs.isError ? <p role="alert" className="text-sm text-destructive-ink">{t("loadFailed")}</p> : null}
          <DataTable
            columns={columns}
            data={items}
            getRowKey={(row) => row.id}
            isLoading={logs.isPending}
            onRowClick={setSelected}
            emptyState={t("empty")}
          />
          {logs.data && logs.data.items.length < logs.data.total ? (
            <Button
              type="button"
              variant="outline"
              className="self-center"
              disabled={logs.isFetching}
              onClick={() => setLimit((current) => current + PAGE)}
            >
              {t("loadMore", { shown: logs.data.items.length, total: logs.data.total })}
            </Button>
          ) : null}
        </CardContent>
      </Card>
      <LogDetail entry={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
