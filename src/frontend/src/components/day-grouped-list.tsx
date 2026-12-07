"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { groupByDay } from "@/lib/format";
import { cn } from "@/lib/utils";

// The divider stays attached to the previous day's last row (a row `border-b`);
// the gap is top padding on the next group, so the order reads: previous rows →
// divider → whitespace → date → that day's rows. Padding lives on the group
// wrapper (not the header) so `first:` targets only the first group, which sits
// tight under the card title.
const GROUP = "pt-5 first:pt-0";
const HEADER = "pb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground";
// Each row: soft round icon + texts + trailing figure. `text-sm` here sizes the
// whole row (including the amount) consistently.
const ROW = "relative flex w-full items-center gap-3 py-3 text-left text-sm";

/**
 * Renders a flat list of movements bucketed into day groups (newest-first),
 * each under an uppercase date header. Every row carries an inset bottom divider
 * except the very last, so a day's separator sits against its last row; the gap
 * before the next date comes from the group's top padding (see GROUP).
 *
 * Horizontal padding is intentionally left to the caller's container so the
 * dividers inset to its content box (card `p-4`, or a `px-4` wrapper). Pass
 * `onItemClick` to make rows clickable (renders a `<button>`); omit it for a
 * static list (renders a `<div>`).
 */
export function DayGroupedList<T>({
  items,
  getKey,
  getDate,
  renderItem,
  onItemClick,
  fit = false,
}: {
  items: T[];
  getKey: (item: T) => string;
  getDate: (item: T) => string | Date;
  renderItem: (item: T) => ReactNode;
  onItemClick?: (item: T) => void;
  /** Fill the parent's height: show only the rows that fit whole, never a cut-off one. */
  fit?: boolean;
}) {
  const groups = groupByDay(items, getDate);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = ref.current;
    if (!fit || !list) return;
    const layout = () => {
      const rows = [...list.querySelectorAll<HTMLElement>("[data-row]")];
      const groupEls = [...list.querySelectorAll<HTMLElement>("[data-group]")];
      for (const el of [...rows, ...groupEls]) el.hidden = false;
      for (const row of rows) delete row.dataset.lastVisible; // also when everything fits again
      const bottom = list.getBoundingClientRect().bottom;
      // Rows are in order, so the first one that spills hides itself and every later one.
      const spill = rows.findIndex((row) => row.getBoundingClientRect().bottom > bottom + 0.5);
      if (spill === -1) return;
      for (const row of rows.slice(spill)) row.hidden = true;
      for (const group of groupEls) group.hidden = !group.querySelector("[data-row]:not([hidden])");
      if (spill > 0) rows[spill - 1].dataset.lastVisible = "";
    };
    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(list);
    return () => {
      observer.disconnect();
      // No longer fitting (the cards stacked): every row shows again.
      for (const el of list.querySelectorAll<HTMLElement>("[data-row], [data-group]")) {
        el.hidden = false;
        delete el.dataset.lastVisible;
      }
    };
  }, [fit, items]);
  return (
    <div ref={ref} className={cn(fit && "h-full overflow-hidden")}>
      {groups.map((group, gi) => (
        <div key={group.key} data-group className={GROUP}>
          <p className={HEADER}>{group.label}</p>
          {group.items.map((item, ri) => {
            const isLast = gi === groups.length - 1 && ri === group.items.length - 1;
            const className = cn(
              ROW,
              !isLast && "border-b data-last-visible:border-b-0",
              onItemClick && "transition-colors hover:bg-muted/50",
            );
            return onItemClick ? (
              <button
                key={getKey(item)}
                data-row
                type="button"
                onClick={() => onItemClick(item)}
                className={className}
              >
                {renderItem(item)}
              </button>
            ) : (
              <div key={getKey(item)} data-row className={className}>
                {renderItem(item)}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
