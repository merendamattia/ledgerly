/** Screen-reader copy of a canvas chart: the same rows the tooltip shows, as a table. */
export function ChartDataTable({ columns, rows }: { columns?: string[]; rows: string[][] }) {
  if (rows.length === 0) return null;
  return (
    <table className="sr-only">
      {columns && (
      <thead>
        <tr>
          {columns.map((column, i) => (
            <th key={i} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      )}
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, j) =>
              j === 0 ? (
                <th key={j} scope="row">
                  {cell}
                </th>
              ) : (
                <td key={j}>{cell}</td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Formats a numeric cell the way the chart tooltip does. */
export function formatCell(value: unknown, formatter?: (value: number) => string): string {
  const n = Number(value);
  if (value == null || Number.isNaN(n)) return "";
  return formatter ? formatter(n) : n.toLocaleString();
}
