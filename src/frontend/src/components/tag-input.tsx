"use client";

import { useMemo } from "react";
import { addTagToNote, extractTags, removeTagFromNote, stripTags } from "@/lib/tags";
import { useExpenses } from "@/hooks/use-expenses";
import { useRecurringExpenses } from "@/hooks/use-recurring";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";

/**
 * Renders a tag picker that edits `#hashtags` directly in the note string.
 */
export function TagInput({
  note,
  onNoteChange,
}: {
  note: string;
  onNoteChange: (next: string) => void;
}) {
  const expenses = useExpenses({ limit: 5000 });
  const recurring = useRecurringExpenses();
  const noteTags = extractTags(note);
  const t = useTranslations("transactionDetail");

  // Distinct tags already used anywhere (notes of movements + recurring rules),
  // excluding ones already in the current note (those render first, as active).
  const suggestions = useMemo(() => {
    const seen = new Set(extractTags(note).map((t) => t.toLowerCase()));
    const out: string[] = [];
    const add = (n?: string | null) => {
      for (const tag of extractTags(n)) {
        const key = tag.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push(tag);
        }
      }
    };
    for (const t of expenses.data ?? []) add(t.note);
    for (const r of recurring.data ?? []) add(r.note);
    return out;
  }, [expenses.data, recurring.data, note]);

  const all = [...noteTags, ...suggestions];

  if (all.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        {t.rich("tagHint", { tag: (chunks) => <span className="font-mono">{chunks}</span> })}
      </p>
    );
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {all.map((tag) => {
        const active = noteTags.some((t) => t.toLowerCase() === tag.toLowerCase());
        return (
          <button
            key={tag.toLowerCase()}
            type="button"
            onClick={() =>
              onNoteChange(active ? removeTagFromNote(note, tag) : addTagToNote(note, tag))
            }
            className={cn(
              "rounded-md px-2 py-0.5 text-xs font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-secondary-foreground hover:bg-muted",
            )}
          >
            #{tag}
          </button>
        );
      })}
    </div>
  );
}

/** Keeps the note preview beside its tags as the movement row changes width. */
export function MovementNote({ id, note, onTagClick }: { id?: string; note?: string | null; onTagClick: (tag: string) => void }) {
  if (!note) return null;
  const description = stripTags(note);
  return (
    <div id={id} className="flex min-w-0 items-baseline gap-1">
      {description && <span className="truncate text-xs text-muted-foreground">{description}</span>}
      <TagChips
        note={note}
        onTagClick={onTagClick}
        className={cn("flex shrink-0 flex-wrap gap-1", description ? "max-w-2/3" : "max-w-full")}
      />
    </div>
  );
}

/** Renders tag chips, optionally wiring clicks to a tag filter. */
export function TagChips({
  note,
  onTagClick,
  className,
}: {
  note?: string | null;
  onTagClick?: (tag: string) => void;
  className?: string;
}) {
  const tags = extractTags(note);
  if (tags.length === 0) return null;
  return (
    <div className={className ?? "flex flex-wrap gap-1"}>
      {tags.map((tag) =>
        onTagClick ? (
          <button
            key={tag.toLowerCase()}
            type="button"
            onClick={() => onTagClick(tag)}
            className="relative min-h-6 max-w-full cursor-pointer rounded bg-secondary px-1.5 py-0.5 text-xs font-medium text-secondary-foreground wrap-anywhere transition-colors hover:bg-muted"
          >
            #{tag}
          </button>
        ) : (
          <span
            key={tag.toLowerCase()}
            className="rounded bg-secondary px-1.5 py-0.5 text-xs font-medium text-secondary-foreground"
          >
            #{tag}
          </span>
        ),
      )}
    </div>
  );
}
