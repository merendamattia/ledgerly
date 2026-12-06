import { compareText } from "@/lib/utils";

export type PositionSortKey = "name" | "type" | "quantity" | "avgCost" | "price" | "cost" | "value" | "gain" | "weight";

type Sortable = { name: string; type: string; quantity: number; avgCost: number; price: number; cost: number; value: number; gain: number };

/**
 * Positions in the table's order: numbers compare as numbers, text by locale, ties by name.
 * Weight is each position's share of the total value, so it sorts like value; the class sorts by
 * the label shown (`typeLabels`: "Azione" before "Obbligazione"), not by its stored key.
 */
export function sortPositions<H extends Sortable>(
  holdings: readonly H[],
  { key, desc }: { key: PositionSortKey; desc: boolean },
  typeLabels: Record<string, string> = {},
): H[] {
  const field = key === "weight" ? "value" : key;
  const shown = (holding: H) => (field === "type" ? (typeLabels[holding.type] ?? holding.type) : holding[field]);
  return [...holdings].sort((a, b) => {
    const x = shown(a);
    const y = shown(b);
    const order = typeof x === "number" && typeof y === "number" ? x - y : compareText(String(x), String(y));
    return (desc ? -order : order) || compareText(a.name, b.name);
  });
}
