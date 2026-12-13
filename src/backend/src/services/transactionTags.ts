import type { TransactionFilters } from "../repositories/transaction.ts";
import { transactionRepository } from "../repositories/transaction.ts";
import { extractTags } from "../utils/tags.ts";

type TagFilters = Pick<TransactionFilters, "from" | "to" | "categoryId" | "direction">;

/** Distinct tags of the user's notes, newest first. The response cache keeps the result per filter. */
export async function listTransactionTags(userId: string, filters: TagFilters = {}): Promise<string[]> {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const row of await transactionRepository.tagNotes(userId, filters)) {
    for (const tag of extractTags(row.note)) {
      const normalized = tag.toLowerCase();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      tags.push(tag);
    }
  }
  return tags;
}
