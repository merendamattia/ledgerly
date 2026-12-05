# Frontend components — guide for Claude

> **ALWAYS, before any task: review ALL available skills and use the relevant ones**
> (`shadcn`, `reui`, `react-nextjs`, `tanstack-query`, `frontend-design`, `impeccable`, `frontend-qa`).
> There may be a skill that solves the problem better.

## Reuse before you create
Check this folder (and `ui/`) before writing new markup. Compose existing pieces:
- `ui/` — shadcn/ui primitives (**Base UI** based: use the `render` prop, not `asChild`).
- `money-amount.tsx` — currency formatting with tabular figures.
- `data-table.tsx` — **generic table** used by accounts, holdings, transactions and cron runs.
  Define `Column<T>[]` and pass `data`, `getRowKey`, `isLoading`.
- `confirm-dialog.tsx` — reusable delete/confirm wrapper.
- `cron-section.tsx` — cron jobs + run history + "Run now".
- `category-badge.tsx` — `CategoryBadge` (per-category tinted pill) + `CategoryIcon` (matching
  tinted icon tile). Tints come from the design's categorical palette, keyed off the category name.
- `app-navigation.ts` — shared route map (primary + workspace items, admin-only flags).
- `app-sidebar.tsx` / `app-header.tsx` — the app shell: shadcn `Sidebar collapsible="icon"` with every
  page (sheet below md, icon rail on first tablet visit; state kept in the `sidebar_state` cookie) and a
  sticky header that owns the page `h1` + subtitle, the route's controls (Cash flow period, contextual
  **+ Add**) and the notifications bell at the far right. Wealth views are a sidebar submenu. Pages
  don't render their own title.
- Filtering = one ReUI `Filters` bar per list (`reui/filters`), every filter a chip with an icon X to
  clear; labels from `use-filter-labels.ts`. Fields with one operator open straight on their value
  (local patch in `reui/filters/filters.tsx`). No header search, no loose selects or tag buttons.
- `chart-header.tsx` — every chart card header: muted title + `ChartMenu` on one row, the `text-3xl` mono
  figure, then `PeriodPerformance` as a sentence ("↗ +25.828 € (+292,64%) da inizio anno"). The privacy
  eye (`PrivacyToggle`, `privacy-mode.tsx`) sits in the app header beside the bell. Area series use the `gradient` fill, the main
  series is `var(--primary)`. Multi-series charts pass `legend` (swatch, label, value per series): the key
  sits on the right of the header, never inside the plot.
- `chart-menu.tsx` — the one control on a chart card: a small ghost button ("YTD", the period only) opening radio
  groups (period, view, flow). Charts carry no chip rows or segmented switches.
- `filter-choice.tsx` — a single-value ReUI filter chip (notifications status, pension fund).
- `row-actions.tsx` — the one action control on a list row: a ⋯ menu with Edit / Delete (confirmed).
  The caller owns the edit dialog (dialogs accept `open`/`onOpenChange`); clicking a row's name opens it too.
- `currency-select.tsx` — every currency field (EUR / USD); never a free-text currency input.
- `date-picker.tsx` — every date field (shadcn Calendar in a popover; "YYYY-MM-DD" in and out, `min`,
  `max`, `required`, optional `prefix` such as "Da"). Never `<input type="date">`.
- `private-number.tsx` — wrap every amount **and every return/change percent** in `PrivateNumber`
  (or `privateText` for canvas/strings) so privacy mode masks it.
- "Load more" lists keep their rows while the longer page loads: pass `keepWhileLimitGrows(filters)`
  as `placeholderData` (`hooks/use-expenses.ts`), so the scroll position stays put.
- `accounts-ledger.tsx` — Wealth → Accounts: one table of accounts and debts. Values change only via the
  edit dialog, whose date the backend records as that day's snapshot.
- `charts/` — `net-worth-chart`, `allocation-chart`, `pension-chart`, `forecast-fan-chart`, `cashflow-sankey`
  (shadcn Chart + Recharts, ECharts via `evilcharts/`; canvas fonts from `chartTheme`). ECharts wrappers
  hide the canvas from assistive tech and render `ChartDataTable` (sr-only) with the tooltip values.
- Dialogs: shared `ui/dialog.tsx` (bottom sheet on mobile, 1rem from every edge on desktop). A movement
  form inside a dialog goes in `<div className={EMBEDDED_FORM_CLASS}>` (`add-transaction-dialog.tsx`).

## Design system ("modern ledger" — see root `DESIGN.md`)
- **Light and dark themes** (`next-themes`, Settings → Appearance). Semantic tokens handle both; `dark:`
  only for raw categorical tints (`category-badge.tsx`, ledger section rows, ticker tints).
- **Fonts:** `font-sans` / `font-display` (Outfit) for words, `font-mono` (JetBrains Mono) for
  **every figure** — always pair with `tabular-nums`.
- **Palette via tokens:** `bg-primary` (green) for CTAs/active nav, `text-positive`/`text-negative`
  for income/expense, `var(--chart-1..6)` categorical ramp. No ink (`bg-sidebar`) cards.
- **Cards:** 16px `border shadow-card ring-0` on opaque `bg-card`; titles `font-display font-semibold`.
- **Motion:** `.animate-fu` (fade-up entrance), `.animate-grow` (bar/progress fills).

## Conventions (shadcn rules)
- Layout via `className` only (`flex`, `gap-*`, `grid`). Prefer semantic tokens over raw hex; the
  only hand-tinted exception is `category-badge.tsx`, which maps the design's per-category palette.
- Use `gap-*`, not `space-x/y-*`. Use `size-*` when width == height.
- Semantic tokens (`bg-background`, `text-muted-foreground`) — no manual `dark:`.
- Status/labels via `Badge`/`CategoryBadge`; empty/loading via the `DataTable` states or `Skeleton`/`Empty`.
- Icons in buttons use `data-icon="inline-start"`; no sizing classes on icons.
- **Selects always show a human label, never the raw key.** Base UI's `<SelectValue />` renders the
  stored value unless the `<Select>` root gets an `items` prop. Always pass `items` — a
  `Record<value, label>` (shared maps like `DIRECTION_LABELS`/`TICKER_TYPE_LABELS` in `lib/format.ts`)
  or `{ value, label }[]` for dynamic lists.

## Data access
- Never fetch the backend directly here. Use the hooks in `src/hooks/*` (TanStack Query over
  the typed Hono RPC client in `src/lib/api-client.ts`). Mutations invalidate the relevant
  query keys (`src/lib/query-keys.ts`).
- Components needing state/effects/handlers must start with `"use client"`.
