"use client";

import { formatShare } from "@/lib/format";

import { Fragment, useMemo, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Hint } from "@/components/hint";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { MoneyAmount } from "@/components/money-amount";
import { usePillars, useUpsertPillar, type Pillar } from "@/hooks/use-rebalance";
import { useAccounts, type Account } from "@/hooks/use-accounts";
import type { DashboardData } from "@/hooks/use-dashboard";
import { useLocaleLabels } from "@/hooks/use-locale-labels";
import { cn, compareText } from "@/lib/utils";

type Holding = DashboardData["netWorth"]["holdings"][number];

const PILLAR_COLORS = ["var(--chart-3)", "var(--chart-4)", "var(--chart-6)", "var(--chart-1)"];
const DEFAULT_NAME_KEYS = ["defaultName1", "defaultName2", "defaultName3", "defaultName4"] as const;

interface MemberValue {
  key: string;
  name: string;
  value: number;
}

/** Resolves a pillar's members to named base-currency values. */
function memberValues(
  pillar: Pillar,
  accountsById: Map<string, Account>,
  holdingsByTicker: Map<string, Holding[]>,
): MemberValue[] {
  const out: MemberValue[] = [];
  for (const m of pillar.members) {
    if (m.cashAccountId) {
      const a = accountsById.get(m.cashAccountId);
      // ponytail: account balance used as-is (no FX) — convert if non-base accounts show up
      if (a) out.push({ key: m.cashAccountId, name: a.name, value: a.balance });
    } else if (m.tickerId) {
      const hs = holdingsByTicker.get(m.tickerId) ?? [];
      const first = hs[0];
      if (first) {
        out.push({
          key: m.tickerId,
          name: first.name,
          value: hs.reduce((s, h) => s + h.value, 0),
        });
      }
    }
  }
  // Largest first, so empty members (0%) end up last; ties by name.
  return out.sort((a, b) => b.value - a.value || compareText(a.name, b.name));
}

/**
 * "Your 4 pillars" card: four named macro-buckets of accounts and assets, each
 * with its total, share, and a per-member breakdown.
 */
export function PillarsCard({
  holdings,
  currency,
  className,
}: {
  holdings: Holding[];
  currency: string;
  className?: string;
}) {
  const t = useTranslations("pillars");
  const pillars = usePillars();
  const accounts = useAccounts();
  const [configuring, setConfiguring] = useState<number | null>(null);

  const accountsById = useMemo(
    () => new Map((accounts.data ?? []).map((a) => [a.id, a])),
    [accounts.data],
  );
  const holdingsByTicker = useMemo(() => {
    const map = new Map<string, Holding[]>();
    for (const h of holdings) map.set(h.tickerId, [...(map.get(h.tickerId) ?? []), h]);
    return map;
  }, [holdings]);

  const byPosition = useMemo(
    () => new Map((pillars.data ?? []).map((p) => [p.position, p])),
    [pillars.data],
  );

  const slots = useMemo(() => {
    return [1, 2, 3, 4].map((position) => {
      const pillar = byPosition.get(position) ?? null;
      const members = pillar ? memberValues(pillar, accountsById, holdingsByTicker) : [];
      return { position, pillar, members, total: members.reduce((s, m) => s + m.value, 0) };
    });
  }, [byPosition, accountsById, holdingsByTicker]);

  const grandTotal = useMemo(() => slots.reduce((s, p) => s + p.total, 0), [slots]);

  const share = (value: number, of: number) => (of > 0 ? (value / of) * 100 : 0);
  const filled = slots.filter((slot) => slot.pillar && slot.total > 0);

  return (
    <Card className={cn("gap-0 p-4 animate-fu", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-base font-semibold">{t("title")}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("subtitle")}</p>
        </div>
        {grandTotal > 0 ? (
          <MoneyAmount
            value={grandTotal}
            currency={currency}
            className="shrink-0 font-mono text-xl font-semibold tracking-tight tabular-nums"
          />
        ) : null}
      </div>

      {/* How the total splits across the pillars: one bar, a segment per pillar. */}
      {filled.length > 0 ? (
        <div className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
          {filled.map(({ position, total }) => (
            <span
              key={position}
              className="h-full min-w-1 animate-grow rounded-full"
              style={{ flexGrow: total, flexBasis: 0, background: PILLAR_COLORS[position - 1] }}
            />
          ))}
        </div>
      ) : null}

      {/* When the card beside it sets a taller row, the pillars share the spare height: each
          row grows by the same amount and keeps its content centred, so the list reads as four
          bands instead of a list with a hole under it. Stacked (mobile) there is nothing to share. */}
      <ul className="mt-3 flex flex-1 flex-col divide-y divide-border">
        {slots.map(({ position, pillar, members, total }) => {
          const color = PILLAR_COLORS[position - 1];
          const name = pillar?.name ?? t("pillarN", { number: position });
          return (
            <li key={position} className="flex grow flex-col justify-center gap-2 py-3 last:pb-1">
              <div className="flex items-center gap-2.5">
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-md font-display text-xs font-bold",
                    pillar ? "text-neutral-950" : "border border-dashed text-muted-foreground",
                  )}
                  style={pillar ? { background: color } : { borderColor: color }}
                >
                  {position}
                </span>
                {pillar ? (
                  <>
                    {/* The name opens the pillar's settings, like every list row. */}
                    <button
                      type="button"
                      onClick={() => setConfiguring(position)}
                      className="min-w-0 flex-1 truncate rounded-sm text-left font-display text-sm font-semibold outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      {name}
                    </button>
                    <MoneyAmount
                      value={total}
                      currency={currency}
                      className="shrink-0 text-right font-mono text-sm font-semibold tabular-nums"
                    />
                    <span className="min-w-12 shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums">
                      {formatShare(share(total, grandTotal), 1)}
                    </span>
                    <Hint label={t("edit")}>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={t("edit")}
                        className="-mr-1 text-muted-foreground"
                        onClick={() => setConfiguring(position)}
                      >
                        <Pencil />
                      </Button>
                    </Hint>
                  </>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-sm font-semibold text-muted-foreground">{name}</p>
                      <p className="text-xs text-pretty text-muted-foreground">{t("groupHint")}</p>
                    </div>
                    <Button variant="outline" size="xs" onClick={() => setConfiguring(position)}>
                      <Plus data-icon="inline-start" />
                      {t("setUp")}
                    </Button>
                  </>
                )}
              </div>

              {pillar ? (
                members.length === 0 ? (
                  <p className="pl-8.5 text-xs text-muted-foreground">{t("noMembers")}</p>
                ) : (
                  // Members under their pillar, value and share of the pillar in aligned columns.
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2.5 gap-y-1 pr-8.5 pl-8.5 text-xs">
                    {members.slice(0, 4).map((m) => (
                      <Fragment key={m.key}>
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="h-1 w-3 shrink-0 rounded-full" style={{ background: color }} />
                          <span className="truncate text-muted-foreground">{m.name}</span>
                        </span>
                        <MoneyAmount
                          value={m.value}
                          currency={currency}
                          className="text-right font-mono tabular-nums"
                        />
                        <span className="min-w-12 text-right font-mono text-muted-foreground tabular-nums">
                          {formatShare(share(m.value, total), 1)}
                        </span>
                      </Fragment>
                    ))}
                    {members.length > 4 ? (
                      <button
                        type="button"
                        onClick={() => setConfiguring(position)}
                        className="col-span-3 justify-self-start rounded-sm text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        {t("more", { count: members.length - 4 })}
                      </button>
                    ) : null}
                  </div>
                )
              ) : null}
            </li>
          );
        })}
      </ul>

      {configuring != null ? (
        <PillarDialog
          position={configuring}
          pillar={byPosition.get(configuring) ?? null}
          accounts={accounts.data ?? []}
          holdings={holdings}
          holdingsByTicker={holdingsByTicker}
          takenBy={pillars.data ?? []}
          currency={currency}
          open
          onOpenChange={(o) => {
            if (!o) setConfiguring(null);
          }}
        />
      ) : null}
    </Card>
  );
}

type Selection = { cashAccountId?: string; tickerId?: string };

/**
 * Config dialog for one pillar: rename it and pick which cash accounts,
 * credits, other assets and investments it groups.
 */
function PillarDialog({
  position,
  pillar,
  accounts,
  holdings,
  holdingsByTicker,
  takenBy,
  currency,
  open,
  onOpenChange,
}: {
  position: number;
  pillar: Pillar | null;
  accounts: Account[];
  holdings: Holding[];
  holdingsByTicker: Map<string, Holding[]>;
  takenBy: Pillar[];
  currency: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { cashCategories } = useLocaleLabels();
  const t = useTranslations("pillars");
  const defaultName = t(DEFAULT_NAME_KEYS[position - 1]);
  const [name, setName] = useState(pillar?.name ?? defaultName);
  const [selected, setSelected] = useState<Selection[]>(
    (pillar?.members ?? []).map((m) =>
      m.cashAccountId ? { cashAccountId: m.cashAccountId } : { tickerId: m.tickerId ?? "" },
    ),
  );
  const upsert = useUpsertPillar();

  // Members claimed by another pillar are disabled to avoid double counting.
  const taken = useMemo(() => {
    const t = { accounts: new Set<string>(), tickers: new Set<string>() };
    for (const p of takenBy) {
      if (p.position === position) continue;
      for (const m of p.members) {
        if (m.cashAccountId) t.accounts.add(m.cashAccountId);
        if (m.tickerId) t.tickers.add(m.tickerId);
      }
    }
    return t;
  }, [takenBy, position]);

  const uniqueHoldings = useMemo(() => {
    const seen = new Set<string>();
    return holdings.filter((h) => !seen.has(h.tickerId) && seen.add(h.tickerId));
  }, [holdings]);

  const isAccountSelected = (id: string) => selected.some((s) => s.cashAccountId === id);
  const isTickerSelected = (id: string) => selected.some((s) => s.tickerId === id);

  function toggleAccount(id: string) {
    setSelected((sel) =>
      isAccountSelected(id) ? sel.filter((s) => s.cashAccountId !== id) : [...sel, { cashAccountId: id }],
    );
  }
  function toggleTicker(id: string) {
    setSelected((sel) =>
      isTickerSelected(id) ? sel.filter((s) => s.tickerId !== id) : [...sel, { tickerId: id }],
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    upsert.mutate(
      { position, name, members: selected },
      {
        onSuccess: () => {
          toast.success(t("saved"));
          onOpenChange(false);
        },
        onError: (err: Error) => toast.error(err.message),
      },
    );
  }

  const rowClass = (checked: boolean, disabled: boolean) =>
    cn(
      "flex items-center gap-2.5 border-b px-3 py-2 text-left text-sm last:border-b-0",
      disabled ? "opacity-40" : "hover:bg-muted/60",
      checked && "bg-muted/40",
    );
  const check = (checked: boolean) => (
    <span
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded border border-muted-foreground/60 text-xs text-background",
        checked && "border-foreground bg-foreground",
      )}
    >
      {checked ? "✓" : ""}
    </span>
  );

  const nonBrokerAccounts = accounts.filter((a) => a.type !== "BROKER");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("pillarN", { number: position })}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="pillar-name">{t("name")}</FieldLabel>
              <Input
                id="pillar-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={defaultName}
                required
              />
            </Field>
            <Field>
              <FieldLabel>{t("investments")}</FieldLabel>
              <div className="flex max-h-40 flex-col overflow-auto rounded-lg border">
                {uniqueHoldings.length === 0 ? (
                  <p className="px-3 py-2.5 text-xs text-muted-foreground">{t("noPositions")}</p>
                ) : (
                  uniqueHoldings.map((h) => {
                    const checked = isTickerSelected(h.tickerId);
                    const disabled = taken.tickers.has(h.tickerId);
                    const value = (holdingsByTicker.get(h.tickerId) ?? []).reduce(
                      (s, x) => s + x.value,
                      0,
                    );
                    return (
                      <button
                        key={h.tickerId}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleTicker(h.tickerId)}
                        className={rowClass(checked, disabled)}
                      >
                        {check(checked)}
                        <span className="min-w-0 flex-1 truncate">{h.name}</span>
                        <MoneyAmount
                          value={value}
                          currency={currency}
                          className="font-mono text-xs text-muted-foreground"
                        />
                      </button>
                    );
                  })
                )}
              </div>
            </Field>
            <Field>
              <FieldLabel>{t("accounts")}</FieldLabel>
              <div className="flex max-h-40 flex-col overflow-auto rounded-lg border">
                {nonBrokerAccounts.length === 0 ? (
                  <p className="px-3 py-2.5 text-xs text-muted-foreground">{t("noAccounts")}</p>
                ) : (
                  nonBrokerAccounts.map((a) => {
                    const checked = isAccountSelected(a.id);
                    const disabled = taken.accounts.has(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleAccount(a.id)}
                        className={rowClass(checked, disabled)}
                      >
                        {check(checked)}
                        <span className="min-w-0 flex-1 truncate">{a.name}</span>
                        <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                          {cashCategories[a.category] ?? a.category}
                        </span>
                        <MoneyAmount
                          value={a.balance}
                          currency={a.currency}
                          className="font-mono text-xs text-muted-foreground"
                        />
                      </button>
                    );
                  })
                )}
              </div>
              <FieldDescription>
                {t("takenHint")}
              </FieldDescription>
            </Field>
            <DialogFooter>
              <Button type="submit" disabled={upsert.isPending}>
                {t("save")}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}
