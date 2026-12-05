// Case/accent-insensitive, number-aware text order ("Conto 2" < "conto 10").
// ponytail: DB collation (alpine/musl) sorts byte-wise, so names are ordered in JS.
const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Compares two labels alphabetically, ignoring case and accents. */
export function compareText(a: string, b: string): number {
  return collator.compare(a, b);
}

/** Sorts `items` in place alphabetically by `key` and returns them. */
export function sortByText<T>(items: T[], key: (item: T) => string): T[] {
  return items.sort((a, b) => compareText(key(a), key(b)));
}
