"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChartNoAxesCombined, RefreshCw, Sparkles, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { ChartHeader, type ChartKeyItem } from "@/components/chart-header";
import { ForecastFanChart } from "@/components/charts/forecast-fan-chart";
import { PeriodPerformance } from "@/components/period-performance";
import { PrivateNumber } from "@/components/private-number";
import { usePrivacyMode } from "@/components/privacy-mode";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAnalysis, useRefreshAnalysis, type AnalysisData } from "@/hooks/use-analysis";
import {
  HORIZON_OPTIONS,
  buildForecastChartRows,
  buildNetWorthExplanation,
  forecastUnavailableState,
  sliceForecastSeries,
  visibleAiInterpretation,
  type ForecastChartRow,
} from "@/lib/analysis-view";
import { formatDate, formatDateTime, formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { Hint } from "@/components/hint";

type Forecast = NonNullable<AnalysisData["forecast"]>;
type Stat = { label: string; value: React.ReactNode };
/** Literal classes per series color, so Tailwind sees them: a solid chip and a line border. */
type Tone = { solid: string; line: string };

const TONES = {
  netWorth: { solid: "bg-chart-3", line: "border-chart-3" },
  income: { solid: "bg-positive", line: "border-positive" },
  expenses: { solid: "bg-negative", line: "border-negative" },
  investments: { solid: "bg-chart-4", line: "border-chart-4" },
} satisfies Record<string, Tone>;
const LINE_SWATCH = "h-0 w-4 rounded-none border-t-2 bg-transparent";

function ForecastLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-[420px] w-full" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Skeleton className="h-[420px] w-full" />
        <Skeleton className="h-[420px] w-full" />
      </div>
    </div>
  );
}

/**
 * One forecast card, in the chart-card pattern: the median at the horizon as the figure, the
 * key on the right of the header, the fan chart, one row of supporting figures, and the method
 * as a muted footnote.
 */
function ForecastSection({
  title,
  figure,
  performance,
  note,
  legend,
  rows,
  currency,
  labels,
  historicalOverlayLabel,
  color,
  stats,
  footnote,
  className,
}: {
  title: string;
  figure: React.ReactNode;
  performance?: React.ReactNode;
  note: string;
  legend: ChartKeyItem[];
  rows: ForecastChartRow[];
  currency: string;
  labels: { today: string; actual: string; median: string; mean: string; range: string; aria: string };
  historicalOverlayLabel?: string;
  color?: string;
  stats: Stat[];
  footnote: string;
  className?: string;
}) {
  return (
    <Card className={cn("gap-0 p-4", className)}>
      <ChartHeader title={title} figure={figure} performance={performance} note={note} legend={legend} />
      <div className="mt-3">
        <ForecastFanChart
          rows={rows}
          currency={currency}
          todayLabel={labels.today}
          actualLabel={labels.actual}
          medianLabel={labels.median}
          meanLabel={labels.mean}
          historicalOverlayLabel={historicalOverlayLabel}
          rangeLabel={labels.range}
          ariaLabel={labels.aria}
          color={color}
        />
      </div>
      <dl
        className={cn(
          "mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-y border-border py-2.5",
          stats.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-4",
        )}
      >
        {stats.map((stat) => (
          <div key={stat.label} className="min-w-0">
            <Hint label={stat.label}><dt className="truncate text-xs text-muted-foreground">{stat.label}</dt></Hint>
            <dd className="font-mono text-sm font-semibold tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 max-w-[72ch] text-xs leading-relaxed text-muted-foreground">{footnote}</p>
    </Card>
  );
}

function AiInterpretation({ data }: { data: AnalysisData }) {
  const t = useTranslations("analysis");
  const { shouldHidePrivateNumbers } = usePrivacyMode();
  const current = data.forecast?.analysis;
  const previous = data.previousAnalysis;
  const interpretation = current?.status === "COMPLETED" ? current.content : previous?.content;
  const content = visibleAiInterpretation(interpretation, shouldHidePrivateNumbers);
  const generationActive =
    data.generation?.status === "PENDING" || data.generation?.status === "RUNNING";
  const showingPrevious =
    (!!content && generationActive) || (current?.status !== "COMPLETED" && !!previous?.content);
  const analysisSections = content
    ? [
        { heading: t("netWorthTitle"), text: content.netWorthAnalysis },
        { heading: t("cashFlowAnalysisTitle"), text: content.cashFlowAnalysis },
        { heading: t("investmentsTitle"), text: content.investmentAnalysis },
      ]
    : [];
  const reportSections = content
    ? [
        { heading: t("keyDrivers"), items: content.keyDrivers },
        { heading: t("risks"), items: content.risksAndUncertainty },
        { heading: t("assumptions"), items: content.assumptions },
      ]
    : [];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-accent-foreground" aria-hidden="true" />
          <CardTitle>{t("aiTitle")}</CardTitle>
        </div>
        {showingPrevious ? <CardDescription>{t("aiPrevious")}</CardDescription> : null}
        {!showingPrevious && (current?.status === "PENDING" || current?.status === "RUNNING") ? (
          <CardDescription>{t("aiPending")}</CardDescription>
        ) : null}
        {/* With no content the body already says it failed; say it once. */}
        {current?.status === "FAILED" && content ? (
          <CardDescription>{t("aiFailed")}</CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {shouldHidePrivateNumbers ? (
          <p className="text-sm text-muted-foreground">{t("aiPrivacyHidden")}</p>
        ) : content ? (
          <div className="flex w-full flex-col gap-5 text-sm leading-relaxed">
            <p className="max-w-[72ch] text-base leading-7">{content.summary}</p>
            <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
              {analysisSections.map(({ heading, text }) => (
                <section
                  key={heading}
                  className="min-w-0 py-4 first:pt-0 last:pb-0 lg:px-4 lg:py-0 lg:first:pl-0 lg:last:pr-0"
                >
                  <h3 className="mb-2 text-sm font-semibold">{heading}</h3>
                  <p className="max-w-[68ch] text-sm leading-relaxed text-muted-foreground">
                    {text}
                  </p>
                </section>
              ))}
            </div>
            <Separator />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {reportSections.map(({ heading, items }) => (
                <section key={heading} className="min-w-0">
                  <h3 className="mb-2 text-sm font-semibold">{heading}</h3>
                  <ul className="flex list-disc flex-col gap-1 pl-4 text-muted-foreground">
                    {items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {current?.status === "FAILED" ? t("aiFailed") : t("aiUnavailable")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function qualityLabel(forecast: Forecast, translate: ReturnType<typeof useTranslations<"analysis">>) {
  if (forecast.payload.assumptions.dataQuality === "STANDARD") return translate("qualityStandard");
  if (forecast.payload.assumptions.dataQuality === "REDUCED") return translate("qualityReduced");
  return translate("qualityNone");
}

function GenerationFailureAlert() {
  const t = useTranslations("analysis");
  return (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertTitle>{t("simulationFailed")}</AlertTitle>
      <AlertDescription>{t("simulationFailedDescription")}</AlertDescription>
    </Alert>
  );
}

/** Renders persisted forecast distributions; horizon changes are cache-only slices. */
export default function AnalysisPage() {
  const t = useTranslations("analysis");
  const query = useAnalysis();
  const refresh = useRefreshAnalysis();
  const [years, setYears] = useState(1);
  const notifiedFailure = useRef<string | null>(null);
  const data = query.data;
  const forecast = data?.forecast ?? null;
  const generationFailed = data?.generation?.status === "FAILED";
  const generationActive =
    data?.generation?.status === "PENDING" || data?.generation?.status === "RUNNING";
  const refreshPending = refresh.isPending || generationActive;
  const horizonItems = Object.fromEntries(
    HORIZON_OPTIONS.map((option) => [String(option.years), t("horizonYears", { years: option.years })]),
  );

  useEffect(() => {
    const failure = data?.generation?.failedAt ? String(data.generation.failedAt) : null;
    if (!failure || data?.generation?.status !== "FAILED" || notifiedFailure.current === failure) return;
    notifiedFailure.current = failure;
    toast.error(t("simulationFailed"));
  }, [data?.generation?.failedAt, data?.generation?.status, t]);

  const rows = useMemo(() => {
    if (!forecast) return null;
    const payload = forecast.payload;
    const end = (key: keyof typeof payload.series) => sliceForecastSeries(payload.series[key], years);
    const currentMonth = <T extends { value: number }>(values: T[]) => values.at(-1)?.value ?? 0;
    return {
      netWorth: buildForecastChartRows({
        history: payload.historical.netWorth,
        forecast: end("netWorth"),
        cutoff: String(forecast.dataCutoff).slice(0, 10),
        currentValue: payload.current.total,
      }),
      income: buildForecastChartRows({
        history: payload.historical.income,
        forecast: end("income"),
        cutoff: String(forecast.dataCutoff).slice(0, 10),
        currentValue: currentMonth(payload.historical.income),
      }),
      expenses: buildForecastChartRows({
        history: payload.historical.expenses,
        forecast: end("expenses"),
        cutoff: String(forecast.dataCutoff).slice(0, 10),
        currentValue: currentMonth(payload.historical.expenses),
      }),
      investments: buildForecastChartRows({
        history: payload.historical.investments,
        historicalOverlay: payload.historical.contributions,
        forecast: end("investments"),
        cutoff: String(forecast.dataCutoff).slice(0, 10),
        currentValue: payload.current.investments,
      }),
    };
  }, [forecast, years]);

  const runRefresh = () => {
    refresh.mutate(undefined, {
      onSuccess: (result) =>
        toast.success(
          result.status === "QUEUED" ? t("simulationQueued") : t("simulationAlreadyRunning"),
        ),
      onError: () => toast.error(t("simulationError")),
    });
  };

  if (query.isLoading) return <ForecastLoading />;

  if (query.isError && !data) {
    return (
      <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
        <AlertDescription>{t("loadErrorDescription")}</AlertDescription>
      </Alert>
    );
  }

  const refreshButton = (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t("newSimulation")}
            disabled={refreshPending}
            onClick={runRefresh}
          />
        }
      >
        {refreshPending ? <Spinner /> : <RefreshCw />}
      </TooltipTrigger>
      <TooltipContent>{t("newSimulation")}</TooltipContent>
    </Tooltip>
  );

  if (!forecast) {
    const unavailable = forecastUnavailableState(data?.generation?.status);
    return (
      <Card className="min-h-[360px]">
        <CardHeader>
          <CardTitle>{t(unavailable.titleKey)}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
          <CardAction>{refreshButton}</CardAction>
        </CardHeader>
        <CardContent className="flex flex-1">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                {unavailable.failed ? <TriangleAlert /> : <ChartNoAxesCombined />}
              </EmptyMedia>
              <EmptyTitle>{t(unavailable.titleKey)}</EmptyTitle>
              <EmptyDescription>{t(unavailable.descriptionKey)}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button type="button" onClick={runRefresh} disabled={refreshPending}>
                {refreshPending ? <Spinner data-icon="inline-start" /> : <RefreshCw data-icon="inline-start" />}
                {t("newSimulation")}
              </Button>
            </EmptyContent>
          </Empty>
        </CardContent>
      </Card>
    );
  }

  if (!forecast.payload.hasData) {
    return (
      <div className="flex flex-col gap-4">
        {generationFailed ? <GenerationFailureAlert /> : null}
        <Card className="min-h-[360px]">
          <CardHeader>
            <CardTitle>{t("noDataTitle")}</CardTitle>
            <CardAction>{refreshButton}</CardAction>
          </CardHeader>
          <CardContent className="flex flex-1">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><ChartNoAxesCombined /></EmptyMedia>
                <EmptyTitle>{t("noDataTitle")}</EmptyTitle>
                <EmptyDescription>{t("noDataDescription")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      </div>
    );
  }

  const payload = forecast.payload;
  const currency = payload.baseCurrency;
  const end = (key: keyof typeof payload.series) => sliceForecastSeries(payload.series[key], years).at(-1)!;
  const money = (value: number) => <PrivateNumber text={formatMoney(value, currency)} />;
  const range = (point: { p10: number; p90: number }) => (
    <>{money(point.p10)} – {money(point.p90)}</>
  );
  const labels = (section: string) => ({
    today: t("today"),
    actual: t("actual"),
    median: t("median"),
    mean: t("mean"),
    range: t("range"),
    aria: t("chartAria", { section }),
  });
  /** Swatches: the actual line solid, the median dashed, the mean dotted — as drawn. */
  const legend = (
    tone: Tone,
    point: { p50: number; mean: number },
    actual: { label: string; value: number },
    overlay?: { label: string; value: number },
  ): ChartKeyItem[] => [
    { label: actual.label, value: money(actual.value), swatch: tone.solid },
    ...(overlay ? [{ label: overlay.label, value: money(overlay.value), swatch: "bg-chart-5" }] : []),
    { label: t("median"), value: money(point.p50), swatch: cn(LINE_SWATCH, "border-dashed", tone.line) },
    { label: t("mean"), value: money(point.mean), swatch: cn(LINE_SWATCH, "border-dotted", tone.line) },
  ];
  /** Change from today's value to the median at the horizon, as one sentence. */
  const growth = (from: number, to: number) =>
    from === 0 ? null : (
      <PeriodPerformance
        pct={((to - from) / Math.abs(from)) * 100}
        amount={to - from}
        currency={currency}
        periodLabel={t("vsToday")}
      />
    );
  const netWorthEnd = end("netWorth");
  const incomeEnd = end("income");
  const expenseEnd = end("expenses");
  const investmentEnd = end("investments");
  const netWorthExplanation = buildNetWorthExplanation({
    years,
    currentValue: payload.current.total,
    forecast: payload.series.netWorth,
    contributions: payload.contributions.netWorth,
  });
  const returnSummary = payload.summary.investmentReturn;
  const horizonNote = t("medianAtHorizon", { years });
  // The chart line is cumulative: read the key value from the same row the line ends on.
  const contributionsToDate = rows!.investments.find((row) => row.today)?.historicalOverlay ?? undefined;

  return (
    <div className="flex flex-col gap-3 animate-fu md:gap-4">
      <Card className="gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="max-w-[72ch] text-sm text-muted-foreground">{t("description")}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <Badge variant="secondary">{qualityLabel(forecast, t)}</Badge>
            <span>{t("lastUpdated", { date: formatDateTime(forecast.generatedAt) })}</span>
            <span aria-hidden>·</span>
            <span>{t("dataThrough", { date: formatDate(forecast.dataCutoff) })}</span>
            <span aria-hidden>·</span>
            <span>{t("lookback", { months: forecast.effectiveLookbackMonths })}</span>
            <span aria-hidden>·</span>
            <span>{t("simulations", { count: formatNumber(forecast.simulationCount, 0) })}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Select
            value={String(years)}
            items={horizonItems}
            onValueChange={(value) => {
              const selected = Number(value);
              if (HORIZON_OPTIONS.some((option) => option.years === selected)) setYears(selected);
            }}
          >
            <SelectTrigger aria-label={t("horizon")} className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {HORIZON_OPTIONS.map((option) => (
                  <SelectItem key={option.years} value={String(option.years)}>
                    {t("horizonYears", { years: option.years })}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {refreshButton}
        </div>
      </Card>

      {query.isError ? (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{t("loadErrorDescription")}</AlertDescription>
        </Alert>
      ) : null}

      {generationFailed ? <GenerationFailureAlert /> : null}

      <div className="grid grid-cols-1 gap-3 md:gap-4 lg:grid-cols-2">
        <ForecastSection
          className="lg:col-span-2"
          title={t("netWorthTitle")}
          figure={money(netWorthEnd.p50)}
          performance={growth(payload.current.total, netWorthEnd.p50)}
          note={horizonNote}
          legend={legend(TONES.netWorth, netWorthEnd, { label: t("actual"), value: payload.current.total })}
          rows={rows!.netWorth}
          currency={currency}
          labels={labels(t("netWorthTitle"))}
          stats={[
            { label: t("startingValue"), value: money(netWorthExplanation.startingValue) },
            { label: t("likelyRange"), value: range(netWorthExplanation) },
            { label: t("savingsContribution"), value: money(netWorthExplanation.savingsContribution) },
            { label: t("marketReturnContribution"), value: money(netWorthExplanation.marketReturnContribution) },
          ]}
          footnote={[
            t("netWorthDescription"),
            t("marketReturnAssumption"),
            payload.assumptions.investmentFallback ? t("investmentFallbackAssumption") : "",
            payload.assumptions.recurringMovementsIncluded ? t("recurringIncluded") : t("recurringNotIncluded"),
          ].filter(Boolean).join(" ")}
        />
        <ForecastSection
          title={t("incomeTitle")}
          figure={money(incomeEnd.p50)}
          note={t("monthlyMedianAtHorizon", { years })}
          legend={legend(TONES.income, incomeEnd, { label: t("actual"), value: payload.historical.income.at(-1)?.value ?? 0 })}
          rows={rows!.income}
          currency={currency}
          color="var(--positive)"
          labels={labels(t("incomeTitle"))}
          stats={[
            { label: t("averageMonthly"), value: money(payload.summary.averageMonthlyIncome) },
            { label: t("variability"), value: money(payload.summary.incomeVariability) },
            { label: t("likelyRange"), value: range(incomeEnd) },
          ]}
          footnote={t("incomeDescription")}
        />
        <ForecastSection
          title={t("expensesTitle")}
          figure={money(expenseEnd.p50)}
          note={t("monthlyMedianAtHorizon", { years })}
          legend={legend(TONES.expenses, expenseEnd, { label: t("actual"), value: payload.historical.expenses.at(-1)?.value ?? 0 })}
          rows={rows!.expenses}
          currency={currency}
          color="var(--negative)"
          labels={labels(t("expensesTitle"))}
          stats={[
            { label: t("averageMonthly"), value: money(payload.summary.averageMonthlyExpenses) },
            { label: t("variability"), value: money(payload.summary.expenseVariability) },
            { label: t("likelyRange"), value: range(expenseEnd) },
          ]}
          footnote={t("expensesDescription")}
        />
        <ForecastSection
          className="lg:col-span-2"
          title={t("investmentsTitle")}
          figure={money(investmentEnd.p50)}
          performance={growth(payload.current.investments, investmentEnd.p50)}
          note={horizonNote}
          legend={legend(
            TONES.investments,
            investmentEnd,
            { label: t("portfolioValue"), value: payload.current.investments },
            contributionsToDate == null ? undefined : { label: t("cumulativeContributions"), value: contributionsToDate },
          )}
          rows={rows!.investments}
          currency={currency}
          color="var(--chart-4)"
          labels={{ ...labels(t("investmentsTitle")), actual: t("portfolioValue") }}
          historicalOverlayLabel={t("cumulativeContributions")}
          stats={[
            { label: t("startingValue"), value: money(payload.current.investments) },
            { label: t("likelyRange"), value: range(investmentEnd) },
            { label: t("averageContributions"), value: money(payload.summary.averageMonthlyContributions) },
            {
              label: t("portfolioReturn"),
              value: returnSummary.cagr == null
                ? "—"
                : <PrivateNumber text={formatPercent(returnSummary.cagr * 100)} />,
            },
          ]}
          footnote={[
            t("investmentsDescription"),
            returnSummary.cagr == null
              ? t("returnUnavailable")
              : t("portfolioReturnPeriod", { months: returnSummary.observationMonths }),
            t("contributionSeparation"),
            t("cumulativeContributionsDescription"),
            t("contributionTimingAssumption"),
          ].join(" ")}
        />
      </div>

      <Alert>
        <TriangleAlert />
        <AlertTitle>{t("estimateNotice")}</AlertTitle>
        <AlertDescription>{years >= 10 ? t("longHorizonWarning") : t("flatAssumption")}</AlertDescription>
      </Alert>

      {data ? <AiInterpretation data={data} /> : null}
    </div>
  );
}
