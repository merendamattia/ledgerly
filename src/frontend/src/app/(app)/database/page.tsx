"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable, type Column } from "@/components/data-table";
import { useTables, useTableData } from "@/hooks/use-database";
import { truncate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AdminGuard } from "@/components/admin-guard";
import { Hint } from "@/components/hint";

const PAGE = 50;
type Row = Record<string, unknown>;

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "—";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** Renders the read-only database browser for inspecting app tables. */
export default function DatabasePage() {
  const t = useTranslations("databasePage");
  const tables = useTables();
  const [table, setTable] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined);

  const tableList = useMemo(() => tables.data?.tables ?? [], [tables.data?.tables]);
  const active = table || tableList[0] || "";

  const data = useTableData(active, {
    search: search.trim() || undefined,
    limit,
    offset: 0,
  });

  /** Switches the active database table and resets filters/pagination. */
  function pickTable(value: string) {
    setTable(value);
    setSearchInput("");
    setSearch("");
    setLimit(PAGE);
  }

  /** Debounces the table search term before querying row data. */
  function onSearch(value: string) {
    setSearchInput(value);
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      setSearch(value);
      setLimit(PAGE);
    }, 300);
  }

  useEffect(() => {
    return () => clearTimeout(debounce.current);
  }, []);

  const columns: Column<Row>[] = useMemo(
    () =>
      (data.data?.columns ?? []).map((col) => ({
        header: col.name,
        className: "whitespace-nowrap",
        cell: (row: Row) => {
          const text = cellText(row[col.name]);
          return (
            <Hint label={text.length > 48 ? text : undefined}>
              <span className="font-mono text-xs">{truncate(text, 48)}</span>
            </Hint>
          );
        },
      })),
    [data.data?.columns],
  );

  const rows = (data.data?.rows ?? []) as Row[];
  const total = data.data?.total ?? 0;
  const hasMore = rows.length < total;

  return (
    <AdminGuard>
      <div className="flex flex-col gap-6">

        <Card>
          <CardContent className="flex flex-col gap-0 p-0 md:flex-row">
            <nav className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 md:max-h-[70vh] md:w-56 md:flex-col md:overflow-x-visible md:overflow-y-auto md:border-r md:border-b-0">
              {tableList.map((t) => (
                <Button
                  key={t}
                  variant="ghost"
                  size="sm"
                  aria-current={t === active ? "true" : undefined}
                  onClick={() => pickTable(t)}
                  className={cn(
                    "shrink-0 justify-start font-mono text-xs md:w-full",
                    t === active && "bg-accent text-accent-foreground",
                  )}
                >
                  {t}
                </Button>
              ))}
            </nav>

            <div className="flex min-w-0 flex-1 flex-col gap-4 p-4">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(e) => onSearch(e.target.value)}
                  placeholder={t("searchPlaceholder")}
                  className="pl-9"
                />
              </div>

              {/* Phones: one card per row (field → value); tables start at md. */}
              <ul className="flex flex-col gap-3 md:hidden">
                {data.isLoading
                  ? Array.from({ length: 3 }, (_, i) => (
                      <li key={i}>
                        <Skeleton className="h-28 w-full" />
                      </li>
                    ))
                  : rows.map((row) => (
                      <li key={String(row.id ?? JSON.stringify(row))} className="rounded-lg border p-3">
                        <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1.5 text-xs">
                          {(data.data?.columns ?? []).map((col) => (
                            <div key={col.name} className="contents">
                              <Hint label={col.name}><dt className="truncate text-muted-foreground">{col.name}</dt></Hint>
                              <dd className="font-mono break-all">{truncate(cellText(row[col.name]), 120)}</dd>
                            </div>
                          ))}
                        </dl>
                      </li>
                    ))}
                {!data.isLoading && rows.length === 0 && (
                  <li className="py-6 text-center text-sm text-muted-foreground">
                    {search ? t("noMatches") : t("empty")}
                  </li>
                )}
              </ul>

              <div className="hidden overflow-x-auto md:block">
                <DataTable
                  columns={columns}
                  data={rows}
                  getRowKey={(r) => String(r.id ?? JSON.stringify(r))}
                  isLoading={data.isLoading}
                  emptyState={
                    <span className="text-sm text-muted-foreground">
                      {search ? t("noMatches") : t("empty")}
                    </span>
                  }
                />
              </div>

              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {t("showing", { shown: rows.length, total })}
                </span>
                {hasMore && (
                  <Button variant="outline" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
                    {t("loadMore")}
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </AdminGuard>
  );
}
