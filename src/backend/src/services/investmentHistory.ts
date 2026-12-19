import { settingsRepository } from "../repositories/settings.ts";
import { investmentTransactionRepository } from "../repositories/investmentTransaction.ts";
import { priceRepository } from "../repositories/price.ts";
import { getFxRate } from "./market/fx.ts";

type FxRateResolver = (base: string, quote: string) => Promise<number>;

export interface PortfolioPoint {
  date: string; // yyyy-mm-dd
  value: number; // market value in base currency
  invested: number; // cumulative net cost basis in base currency
  netContributions: number; // cumulative signed gross principal flows in base currency
}

/**
 * Formats a Date as the yyyy-mm-dd key used by portfolio history points.
 */
function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Daily portfolio value from the first investment transaction to today, using
 * the persisted price history of every held ticker. Quantity at each day is the
 * cumulative buys − sells up to that day; the price is the latest close ≤ day.
 * FX uses the current rate (historical FX is not modelled here).
 */
export async function computeInvestmentHistory(
  userId: string,
  resolveFxRate: FxRateResolver = getFxRate,
): Promise<PortfolioPoint[]> {
  const [txs, baseCurrency] = await Promise.all([
    investmentTransactionRepository.listAll(userId),
    settingsRepository.baseCurrency(userId),
  ]);
  if (txs.length === 0) return [];
  const currencyOf = new Map(txs.map((t) => [t.tickerId, t.ticker.currency]));
  const currencies = [...new Set(currencyOf.values())];
  const [prices, fxEntries] = await Promise.all([
    priceRepository.seriesByTickerIds([...currencyOf.keys()]),
    Promise.all(currencies.map(async (cur) => [cur, await resolveFxRate(cur, baseCurrency)] as const)),
  ]);
  const fxByCurrency = new Map(fxEntries);

  // Keep the cursors beside their series. The daily scan needs no map lookups.
  type Trade = { date: number; qty: number; cost: number; netContribution: number };
  type Quote = { date: number; close: number };
  const positions = new Map<string, {
    trades: Trade[]; quotes: Quote[]; fx: number;
    nextTrade: number; nextQuote: number; quantity: number; close: number;
  }>();
  for (const [id, currency] of currencyOf) {
    positions.set(id, {
      trades: [], quotes: [], fx: fxByCurrency.get(currency) ?? 1,
      nextTrade: 0, nextQuote: 0, quantity: 0, close: 0,
    });
  }
  for (const p of prices) {
    positions.get(p.tickerId)?.quotes.push({ date: p.date.getTime(), close: Number(p.close) });
  }
  for (const t of txs) {
    const position = positions.get(t.tickerId)!;
    const fx = position.fx;
    const signedQty = t.side === "BUY" ? Number(t.quantity) : -Number(t.quantity);
    // Net invested: + (qty*price+fee) on buy, − (qty*price−fee) on sell.
    const gross = Number(t.quantity) * Number(t.price);
    const cost = (t.side === "BUY" ? gross + Number(t.fee) : -(gross - Number(t.fee))) * fx;
    // Market flows use signed gross principal. Fees affect net worth separately
    // and must never be mistaken for portfolio performance.
    const netContribution = (t.side === "BUY" ? gross : -gross) * fx;
    position.trades.push({
      date: t.date.getTime(),
      qty: signedQty,
      cost,
      netContribution,
    });
  }

  const startMs = txs[0].date.getTime();
  const start = new Date(startMs);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const series = [...positions.values()];
  let invested = 0;
  let netContributions = 0;

  const points: PortfolioPoint[] = [];
  const day = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  for (; day.getTime() <= today.getTime(); day.setUTCDate(day.getUTCDate() + 1)) {
    const dayMs = day.getTime();
    let value = 0;
    for (const position of series) {
      const { trades, quotes } = position;
      while (position.nextTrade < trades.length && trades[position.nextTrade].date <= dayMs) {
        const trade = trades[position.nextTrade++];
        position.quantity += trade.qty;
        invested += trade.cost;
        netContributions += trade.netContribution;
      }
      while (position.nextQuote < quotes.length && quotes[position.nextQuote].date <= dayMs) {
        position.close = quotes[position.nextQuote++].close;
      }
      if (position.quantity > 0) value += position.quantity * position.close * position.fx;
    }
    points.push({
      date: isoDay(day),
      value,
      invested: Math.max(0, invested),
      netContributions,
    });
  }
  return points;
}
