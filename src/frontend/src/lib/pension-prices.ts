// Parses month-end unit values pasted from a pension fund's public table, e.g.
// the Fon.Te. year accordion copied as "Ottobre\n26,659\nSettembre\n26,576".
// Also accepts one "dd/mm/yyyy 26,659" or "yyyy-mm-dd 26.659" pair per line.

const MONTHS: Record<string, number> = {
  gen: 0, jan: 0, feb: 1, mar: 2, apr: 3, mag: 4, may: 4, giu: 5, jun: 5,
  lug: 6, jul: 6, ago: 7, aug: 7, set: 8, sep: 8, ott: 9, oct: 9, nov: 10, dic: 11, dec: 11,
};
const MONTH_WORDS = new Set([
  "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre",
  "ottobre", "novembre", "dicembre", "january", "february", "march", "april", "may", "june", "july",
  "august", "september", "october", "november", "december", ...Object.keys(MONTHS),
]);

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const monthEnd = (y: number, m: number) => iso(y, m, new Date(Date.UTC(y, m + 1, 0)).getUTCDate());

/** "26,659" / "26.659" / "1.026,659" → number. */
function parseDecimal(raw: string): number {
  const s = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
  return Number(s);
}

export interface ParsedUnitPrice {
  date: string; // yyyy-mm-dd
  price: number;
}

/** Month names resolve to the last day of that month in `year`. Later duplicates win. */
export function parseUnitPrices(text: string, year: number): ParsedUnitPrice[] {
  const byDate = new Map<string, number>();
  const num = String.raw`(\d{1,6}(?:[.,]\d+)*)`;
  const dated = new RegExp(String.raw`\b(\d{4})-(\d{2})-(\d{2})\b[\s;:,|]+${num}|\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b[\s;:,|]+${num}`, "g");
  for (const m of text.matchAll(dated)) {
    const [y, mo, d, raw] = m[1] ? [m[1], m[2], m[3], m[4]] : [m[7], m[6], m[5], m[8]];
    byDate.set(iso(Number(y), Number(mo) - 1, Number(d)), parseDecimal(raw));
  }
  const named = new RegExp(String.raw`\b([a-zA-Z]{3,9})\.?[\s;:,|]+${num}`, "g");
  for (const m of text.matchAll(named)) {
    const word = m[1].toLowerCase();
    if (!MONTH_WORDS.has(word)) continue;
    byDate.set(monthEnd(year, MONTHS[word.slice(0, 3)]), parseDecimal(m[2]));
  }
  return [...byDate]
    .filter(([, price]) => Number.isFinite(price) && price > 0)
    .map(([date, price]) => ({ date, price }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
