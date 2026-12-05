import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

/**
 * Merges conditional class names and resolves Tailwind utility conflicts.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true })

/** Alphabetical, case/accent-insensitive, number-aware label comparison. */
export function compareText(a: string, b: string) {
  return collator.compare(a, b)
}
