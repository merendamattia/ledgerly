import { holdingRepository } from "../repositories/holding.ts";
import { investmentTransactionRepository } from "../repositories/investmentTransaction.ts";
import { pensionRepository } from "../repositories/pension.ts";
import { priceRepository } from "../repositories/price.ts";
import { compareText } from "../utils/sort.ts";

export interface AssetReturnMatrixRow {
  id: string;
  name: string;
  symbol: string;
  type: string;
  currency: string;
  firstAdded: string;
  start: number | null;
  months: (number | null)[];
  returnPct: number | null;
}

export interface AssetReturnMatrixYear {
  year: number;
  nextYear: number;
  rows: AssetReturnMatrixRow[];
}

export interface AssetReturnMatrix {
  monthLabels: string[];
  years: AssetReturnMatrixYear[];
}

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function dayMsOf(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function monthEndMs(year: number, month: number): number {
  return Date.UTC(year, month + 1, 0);
}

function valueOnOrBefore(series: { date: number; close: number }[], boundary: number): number | null {
  let lo = 0;
  let hi = series.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (series[mid].date <= boundary) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best >= 0 ? series[best].close : null;
}

interface ReturnSource {
  id: string;
  name: string;
  symbol: string;
  type: string;
  currency: string;
  firstAddedMs: number;
  series: { date: number; close: number }[];
}

/** Held tickers, valued from their market (or manual) price history. */
async function tickerSources(userId: string): Promise<ReturnSource[]> {
  const holdings = await holdingRepository.list(userId);
  const tickerIds = [...new Set(holdings.map((h) => h.tickerId))];
  if (tickerIds.length === 0) return [];

  const [allTxs, prices] = await Promise.all([
    investmentTransactionRepository.listAll(userId),
    priceRepository.seriesByTickerIds(tickerIds),
  ]);
  const txs = allTxs.filter((tx) => tickerIds.includes(tx.tickerId));
  if (txs.length === 0) return [];

  const txByTicker = new Map<string, typeof txs>();
  const providerByTicker = new Map(holdings.map((h) => [h.tickerId, h.ticker.provider]));
  for (const tx of txs) {
    const arr = txByTicker.get(tx.tickerId) ?? [];
    arr.push(tx);
    txByTicker.set(tx.tickerId, arr);
  }

  const pricesByTicker = new Map<string, { date: number; close: number }[]>();
  for (const price of prices) {
    const arr = pricesByTicker.get(price.tickerId) ?? [];
    arr.push({ date: dayMsOf(price.date), close: Number(price.close) });
    pricesByTicker.set(price.tickerId, arr);
  }

  // Transaction prices are a local fallback for sparse manual assets only.
  // Provider-backed assets must use market history, otherwise a buy price can
  // masquerade as a month-end close.
  for (const [tickerId, tickerTxs] of txByTicker) {
    if (providerByTicker.get(tickerId) !== "manual") continue;
    const arr = pricesByTicker.get(tickerId) ?? [];
    const seen = new Set(arr.map((point) => point.date));
    for (const tx of tickerTxs) {
      const date = dayMsOf(tx.date);
      if (!seen.has(date)) {
        arr.push({ date, close: Number(tx.price) });
        seen.add(date);
      }
    }
    arr.sort((a, b) => a.date - b.date);
    pricesByTicker.set(tickerId, arr);
  }

  const sources: ReturnSource[] = [];
  for (const holding of holdings) {
    const tickerTxs = txByTicker.get(holding.tickerId);
    const series = pricesByTicker.get(holding.tickerId) ?? [];
    if (!tickerTxs?.length || series.length === 0) continue;
    sources.push({
      id: holding.tickerId,
      name: holding.ticker.name,
      symbol: holding.ticker.symbol,
      type: holding.ticker.type,
      currency: holding.ticker.currency,
      firstAddedMs: dayMsOf(tickerTxs[0].date),
      series,
    });
  }
  return sources;
}

/** Pension funds, valued from the compartment's public month-end unit prices. */
async function pensionSources(userId: string): Promise<ReturnSource[]> {
  const funds = await pensionRepository.unitPriceHistory(userId);
  return funds.map((fund) => {
    const series = fund.unitPrices.map((p) => ({ date: dayMsOf(p.date), close: Number(p.price) }));
    return {
      id: fund.id,
      name: fund.name,
      symbol: "PENSION",
      type: "PENSION",
      currency: fund.currency,
      firstAddedMs: series[0].date,
      series,
    };
  });
}

/** Annual asset-return matrix from each held asset's first transaction (or a fund's first unit price). */
export async function computeAssetReturnMatrix(userId: string): Promise<AssetReturnMatrix> {
  const [tickers, pensions] = await Promise.all([tickerSources(userId), pensionSources(userId)]);
  const sources = [...tickers, ...pensions].sort(
    (a, b) => compareText(a.name, b.name) || compareText(a.symbol, b.symbol),
  );
  if (sources.length === 0) return { monthLabels: MONTH_LABELS, years: [] };

  const firstYear = new Date(Math.min(...sources.map((src) => src.firstAddedMs))).getUTCFullYear();
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const todayMs = today.getTime();
  const currentYear = today.getUTCFullYear();

  const years: AssetReturnMatrixYear[] = [];
  for (let year = firstYear; year <= currentYear; year++) {
    const rows: AssetReturnMatrixRow[] = [];
    const yearEnd = Date.UTC(year, 11, 31);

    for (const src of sources) {
      const { series, firstAddedMs } = src;
      if (firstAddedMs > yearEnd) continue;

      const start = valueOnOrBefore(series, Date.UTC(year - 1, 11, 31));
      const months = MONTH_LABELS.map((_, month) => {
        const monthStart = Date.UTC(year, month, 1);
        if (monthStart > todayMs || monthEndMs(year, month) < firstAddedMs) return null;
        return valueOnOrBefore(series, Math.min(monthEndMs(year, month), todayMs));
      });
      const end = [...months].reverse().find((value): value is number => value != null) ?? null;

      rows.push({
        id: src.id,
        name: src.name,
        symbol: src.symbol,
        type: src.type,
        currency: src.currency,
        firstAdded: isoDay(new Date(firstAddedMs)),
        start,
        months,
        returnPct: start != null && start !== 0 && end != null ? (end / start - 1) * 100 : null,
      });
    }

    if (rows.length > 0) years.push({ year, nextYear: year + 1, rows });
  }

  return { monthLabels: MONTH_LABELS, years };
}
