import type { ReactNode } from "react";

/**
 * Header of every chart card, read top to bottom: the title with the card's
 * menu on the same row, the figure, then the period change as a sentence and an
 * optional note. Nothing floats beside the figure.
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
    <div className="flex flex-col gap-1">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="truncate text-sm font-medium text-muted-foreground">{title}</h2>
        {children ? <div className="-mr-2 flex shrink-0 items-center">{children}</div> : null}
      </div>
      <p className="font-mono text-3xl leading-none font-semibold tracking-tight tabular-nums">{figure}</p>
      {performance ? <div className="mt-1">{performance}</div> : null}
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}
