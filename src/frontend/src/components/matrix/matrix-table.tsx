"use client";

import { Fragment, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PrivateNumber } from "@/components/private-number";
import { cn } from "@/lib/utils";
import { formatMoney, formatNumber, formatPercent, monthLabel } from "@/lib/format";
import type { AssetMatrix } from "@/hooks/use-asset-matrix";
import { currentPeriodDelta } from "./matrix-delta";

// Sticky left columns: Asset (0) · Today (12rem) · MoM (19rem) · YTD (24.5rem). Month columns scroll.
const ASSET = "sticky left-0 z-20 w-36 min-w-36 max-w-36 wrap-anywhere px-4 py-2.5 text-left md:w-48 md:min-w-48 md:max-w-none";
const VALUE = "md:sticky md:left-48 md:z-20 w-28 min-w-28 px-3.5 py-2.5 text-right";
const DELTA = "md:sticky md:left-[19rem] md:z-20 w-[5.5rem] min-w-[5.5rem] px-3 py-2.5 text-right";
const YTD_COL = "md:sticky md:left-[24.5rem] md:z-20 w-24 min-w-24 px-3.5 py-2.5 text-right";
const MONTH = "w-[5.75rem] min-w-[5.75rem] px-3 py-2.5 text-right";
const SPAN = 4; // Columns before the months. Only the asset stays pinned on phones.

// Current column highlight tint.
const CURRENT = "bg-accent";
const CURRENT_BORDER = "border-primary/25";

// Trend sparkline parked for now; YTD % is easier to scan in the sticky column.
/*
function Sparkline({ values }: { values: (number | null)[] }) {
  const pointsWithIndex = values
    .map((value, index) => ({ value, index }))
    .filter((point): point is { value: number; index: number } => point.value != null);
  if (pointsWithIndex.length < 2) return <span className="text-muted-foreground">—</span>;

  const nums = pointsWithIndex.map((point) => point.value);
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const range = max - min || 1;
  const points = pointsWithIndex
    .map(({ value, index }) => {
      const x = (index / (values.length - 1 || 1)) * 88;
      const y = 26 - ((value - min) / range) * 22;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const up = nums[nums.length - 1] >= nums[0];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 88 30"
      preserveAspectRatio="none"
      className={cn("ml-auto block h-[22px] w-[88px] overflow-visible", up ? "text-positive" : "text-negative-ink")}
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
*/

/** A signed delta figure, dimmed when undefined. */
function Delta({ value, onDark = false }: { value: number | null; onDark?: boolean }) {
  if (value == null) return <span className="text-muted-foreground">—</span>;
  return (
    <span
      className={cn(
        "font-mono",
        value < 0
          ? onDark
            ? "text-negative"
            : "text-negative-ink"
          : onDark
            ? "text-primary"
            : "text-positive",
      )}
    >
      <PrivateNumber text={formatPercent(value)} />
    </span>
  );
}

/** A private monetary figure, dimmed when zero/blank. */
function Money({ value, currency }: { value: number | null; currency: string }) {
  if (value == null) return <span className="text-muted-foreground">—</span>;
  return (
    <PrivateNumber
      text={formatMoney(value, currency)}
      className={cn("font-mono", value === 0 && "text-muted-foreground")}
    />
  );
}

// Backend group categories -> `matrix` message keys (unknown names render as-is).
const GROUP_KEYS: Record<string, "groupStocksEtf" | "groupBonds" | "groupCrypto" | "groupCash" | "groupOthers" | "groupPension" | "groupReceivables" | "groupDebts"> = {
  "Stocks - ETF": "groupStocksEtf",
  Bonds: "groupBonds",
  Crypto: "groupCrypto",
  "Cash - Liquidity": "groupCash",
  Others: "groupOthers",
  Pension: "groupPension",
  Receivables: "groupReceivables",
  Debts: "groupDebts",
};

/** Renders the wide net-worth matrix: assets (rows) × month boundaries (columns). */
/** `action` sits at the right of the table header (the CSV export). */
export function MatrixTable({ data, isLoading, action }: { data?: AssetMatrix; isLoading: boolean; action?: ReactNode }) {
  const t = useTranslations("matrix");
  if (isLoading) return <Skeleton className="h-[28rem] w-full rounded-[var(--card-radius)]" />;
  if (!data || data.months.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground">
        {t("tableEmpty")}
      </Card>
    );
  }

  const { months, groups, summary, fx, netWorthOther, baseCurrency } = data;
  const asOf = new Date();

  /** A muted band row that introduces a section (sticky label, optional total). */
  const bandRow = (label: string, total?: string) => (
    <tr>
      <td
        colSpan={SPAN + months.length}
        className="border-y border-border bg-muted/70 p-0"
      >
        <div className="sticky left-0 inline-flex items-center gap-3 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
          {total ? (
            <span className="font-mono text-xs font-medium normal-case tracking-normal text-muted-foreground">
              {total}
            </span>
          ) : null}
        </div>
      </td>
    </tr>
  );

  /** Column headers shared by both tables. */
  const head = (valueLabel: string) => (
    <thead>
      <tr className="bg-card text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <th className={cn(ASSET, "z-30 border-b border-r border-border bg-card")}>{t("asset")}</th>
        <th className={cn(VALUE, "md:z-30 border-b border-r", CURRENT_BORDER, CURRENT, "text-accent-foreground")}>
          {valueLabel}
        </th>
        <th className={cn(DELTA, "md:z-30 border-b border-r border-border bg-card")}>{t("mom")}</th>
        <th className={cn(YTD_COL, "md:z-30 border-b border-r border-border bg-card text-right")}>{t("ytd")}</th>
        {months.map((m, i) => (
          <th
            key={m}
            className={cn(MONTH, "border-b border-border font-mono", i === months.length - 1 && CURRENT)}
          >
            {monthLabel(m)}
          </th>
        ))}
      </tr>
    </thead>
  );

  /** A non-monetary series row (FX rates, net worth in other currencies). */
  const seriesRow = (row: AssetMatrix["fx"][number], bold = false) => {
    const fmt = (v: number | null) => (v == null ? "—" : formatNumber(v, row.digits));
    return (
      <tr key={row.label} className="border-t border-border hover:bg-muted/30">
        <td className={cn(ASSET, "border-r border-border bg-card font-medium", bold && "font-semibold")}>
          {row.label}
        </td>
        <td className={cn(VALUE, "border-r font-mono", CURRENT_BORDER, CURRENT)}>{fmt(row.current)}</td>
        <td className={cn(DELTA, "border-r border-border bg-card")}>
          <Delta value={currentPeriodDelta(row.current, row.values, months, "month", asOf)} />
        </td>
        <td className={cn(YTD_COL, "border-r border-border bg-card")}>
          <Delta value={currentPeriodDelta(row.current, row.values, months, "year", asOf)} />
        </td>
        {row.values.map((v, i) => (
          <td
            key={i}
            className={cn(MONTH, "font-mono", i === months.length - 1 && CURRENT)}
          >
            {v == null ? <span className="text-muted-foreground">—</span> : formatNumber(v, row.digits)}
          </td>
        ))}
      </tr>
    );
  };

  return (
    <div className="flex flex-col gap-3 md:gap-4">
      {/* Asset matrix */}
      <Card className="animate-fu overflow-hidden p-0">
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <div className="font-display text-base font-semibold tracking-tight">{t("assetMatrix")}</div>
            <div className="mt-0.5 text-sm text-muted-foreground">
              {t("assetMatrixDescription")}
            </div>
          </div>
          {action}
        </div>

        <div role="region" aria-label={t("assetMatrix")} tabIndex={0} className="overflow-x-auto focus-visible:outline-ring">
          <table className="w-full border-separate border-spacing-0 text-sm tabular-nums">
            {head(t("today"))}
            <tbody>
              {groups.map((group) => {
                const total = group.rows.reduce((acc, r) => acc + r.current, 0);
                const signed = group.category === "Debts" ? -total : total;
                return (
                  <Fragment key={group.category}>
                    {bandRow(
                      GROUP_KEYS[group.category] ? t(GROUP_KEYS[group.category]) : group.category,
                      `${t("positions", { count: group.rows.length })} · ${formatMoney(signed, baseCurrency)}`,
                    )}
                    {group.rows.map((row) => (
                      <tr key={row.id} className="border-t border-border hover:bg-muted/30">
                        <td className={cn(ASSET, "border-r border-border bg-card font-medium")}>
                          {row.label}
                        </td>
                        <td className={cn(VALUE, "border-r", CURRENT_BORDER, CURRENT)}>
                          <Money value={row.current} currency={baseCurrency} />
                        </td>
                        <td className={cn(DELTA, "border-r border-border bg-card")}>
                          <Delta value={currentPeriodDelta(row.current, row.values, months, "month", asOf)} />
                        </td>
                        <td className={cn(YTD_COL, "border-r border-border bg-card")}>
                          <Delta value={currentPeriodDelta(row.current, row.values, months, "year", asOf)} />
                        </td>
                        {row.values.map((v, i) => (
                          <td key={i} className={cn(MONTH, i === months.length - 1 && CURRENT)}>
                            <Money value={v} currency={baseCurrency} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </Fragment>
                );
              })}

              {/* Net worth total row (ink). */}
              <tr className="font-semibold text-sidebar-accent-foreground">
                <td className={cn(ASSET, "border-t-2 border-sidebar bg-sidebar")}>
                  {t("netWorthIn", { currency: baseCurrency })}
                </td>
                <td className={cn(VALUE, "border-t-2 border-sidebar bg-sidebar-accent font-mono text-primary")}>
                  <PrivateNumber text={formatMoney(summary.netWorthCurrent, baseCurrency)} />
                </td>
                <td className={cn(DELTA, "border-t-2 border-sidebar bg-sidebar")}>
                  <Delta
                    value={currentPeriodDelta(
                      summary.netWorthCurrent,
                      summary.netWorth,
                      months,
                      "month",
                      asOf,
                    )}
                    onDark
                  />
                </td>
                <td className={cn(YTD_COL, "border-t-2 border-sidebar bg-sidebar")}>
                  <Delta
                    value={currentPeriodDelta(
                      summary.netWorthCurrent,
                      summary.netWorth,
                      months,
                      "year",
                      asOf,
                    )}
                    onDark
                  />
                </td>
                {summary.netWorth.map((v, i) => (
                  <td
                    key={i}
                    className={cn(MONTH, "border-t-2 border-sidebar bg-sidebar font-mono")}
                  >
                    <PrivateNumber text={formatMoney(v, baseCurrency)} />
                  </td>
                ))}
              </tr>

              {/* P/L % m/m row (heatmap). */}
              <tr className="border-t border-border text-xs italic">
                <td className={cn(ASSET, "border-r border-border bg-card not-italic font-medium")}>
                  {t("plMom")}
                </td>
                <td className={cn(VALUE, "border-r border-border bg-card")} />
                <td className={cn(DELTA, "border-r border-border bg-card")} />
                <td className={cn(YTD_COL, "border-r border-border bg-card")} />
                {summary.plPct.map((v, i) => {
                  // Tint strength follows the size of the change, capped at 26%.
                  const intensity = v == null ? null : (6 + Math.min(1, Math.abs(v) / 60) * 20).toFixed(1);
                  const tint =
                    v == null
                      ? undefined
                      : `color-mix(in srgb, var(${v >= 0 ? "--positive" : "--negative"}) ${intensity}%, transparent)`;
                  return (
                    <td
                      key={i}
                      style={tint ? { backgroundColor: tint } : undefined}
                      className={cn(
                        MONTH,
                        "font-mono font-semibold not-italic",
                        // The tint carries the sign; the figure stays foreground for contrast.
                        v == null ? "text-muted-foreground" : "text-foreground",
                      )}
                    >
                      {v == null ? "—" : <PrivateNumber text={formatPercent(v)} />}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {/* FX & multi-currency net worth */}
      {(fx.length > 0 || netWorthOther.length > 0) && (
        <Card className="animate-fu overflow-hidden p-0">
          <div className="border-b border-border px-6 py-4">
            <div className="font-display text-base font-semibold tracking-tight">
              {t("fxTitle")}
            </div>
            <div className="mt-0.5 text-sm text-muted-foreground">
              {t("fxDescription")}
            </div>
          </div>
          <div role="region" aria-label={t("fxTitle")} tabIndex={0} className="overflow-x-auto focus-visible:outline-ring">
            <table className="w-full border-separate border-spacing-0 text-sm tabular-nums">
              {head(t("today"))}
              <tbody>
                {fx.length > 0 && (
                  <>
                    {bandRow(t("exchangeRates"))}
                    {fx.map((row) => seriesRow(row))}
                  </>
                )}
                {netWorthOther.length > 0 && (
                  <>
                    {bandRow(t("netWorthOther"))}
                    {netWorthOther.map((row) => seriesRow(row, true))}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
