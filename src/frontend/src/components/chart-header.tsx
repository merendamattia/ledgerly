import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One series of a chart, named with its swatch and current value. */
export type ChartKeyItem = { label: string; value: ReactNode; swatch: string };

/**
 * Header of every chart card, read top to bottom: the title with the card's
 * menu on the same row, then the figure with its period change. When the chart
 * has several series, their key (swatch, name, value) sits on the right of the
 * figure, so the legend and the numbers it explains are one block.
 */
export function ChartHeader({
  title,
  figure,
  performance,
  note,
  legend,
  children,
}: {
  title: string;
  figure: ReactNode;
  performance?: ReactNode;
  note?: ReactNode;
  legend?: ChartKeyItem[];
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="truncate text-sm font-medium text-muted-foreground">{title}</h2>
        {children ? <div className="-mr-2 flex shrink-0 items-center">{children}</div> : null}
      </div>
      {/* One row even on a phone: the figure column wraps its period line, the key keeps its width. */}
      <div className="flex items-end justify-between gap-x-4 sm:gap-x-6">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-mono text-3xl leading-none font-semibold tracking-tight tabular-nums">{figure}</p>
          {performance ? <div className="mt-1">{performance}</div> : null}
          {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
        </div>
        {legend?.length ? (
          <dl className="grid shrink-0 grid-cols-[auto_auto] items-center gap-x-3 gap-y-1 text-sm sm:gap-x-4">
            {legend.map((item) => (
              <div key={item.label} className="contents">
                <dt className="flex items-center gap-2 text-muted-foreground">
                  <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px]", item.swatch)} />
                  {item.label}
                </dt>
                <dd className="text-right font-mono font-medium tabular-nums">{item.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </div>
  );
}
