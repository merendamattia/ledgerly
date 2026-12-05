import type { ReactNode } from "react";

/**
 * Header of every chart card: title, then the figure with its period change on
 * the same baseline; actions (privacy toggle, chart menu) sit top-right.
 */
export function ChartHeader({
  title,
  figure,
  performance,
  note,
  children,
}: {
  title: string;
  figure: ReactNode;
  performance?: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums">{figure}</span>
          {performance}
        </div>
        {note ? <p className="mt-0.5 text-xs text-muted-foreground">{note}</p> : null}
      </div>
      {children ? <div className="flex shrink-0 items-center gap-1">{children}</div> : null}
    </div>
  );
}
