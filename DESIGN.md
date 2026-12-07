---
name: Ledgerly — The Quiet Ledger
description: A neutral finance console, light or dark — ledger precision, one green voice, color only where money means something.
colors:
  background: "oklch(0.9702 0 0)"          # cool neutral canvas
  foreground: "oklch(0.2046 0 0)"          # near-black text
  card: "oklch(1 0 0)"
  card-foreground: "oklch(0.2046 0 0)"
  popover: "oklch(1 0 0)"
  primary: "oklch(0.5 0.13 155.8)"         # Supabase green, AA with white text — CTAs, active nav, focus
  primary-foreground: "oklch(1 0 0)"
  secondary: "oklch(0.9551 0 0)"
  muted: "oklch(0.9551 0 0)"
  muted-foreground: "oklch(0.5103 0 0)"
  accent: "oklch(0.9461 0 0)"
  border: "oklch(0.8975 0 0)"
  input: "oklch(0.78 0 0)"                 # field stroke, ≥1.5:1 on white
  ring: "oklch(0.5 0.13 155.8)"
  positive: "oklch(0.5 0.12 155.8)"        # money in, gains
  negative: "oklch(0.5523 0.1927 32.7272)" # money out, losses (fills, charts)
  negative-ink: "oklch(0.49 0.17 32.7)"    # AA text tone of negative
  destructive: "oklch(0.5523 0.1927 32.7272)"
  accent-gold: "oklch(0.7686 0.1647 70.0804)"
  sidebar: "oklch(0.9851 0 0)"
  sidebar-foreground: "oklch(0.4386 0 0)"
  sidebar-accent: "oklch(0.9302 0 0)"
  chart-1: "oklch(0.8348 0.1302 160.908)"  # mint
  chart-2: "oklch(0.6231 0.188 259.8145)"  # blue
  chart-3: "oklch(0.6056 0.2189 292.7172)" # violet
  chart-4: "oklch(0.7686 0.1647 70.0804)"  # amber
  chart-5: "oklch(0.6959 0.1491 162.4796)" # teal-green
  chart-6: "oklch(0.5523 0.1927 32.7272)"  # coral
typography:
  headline:
    fontFamily: "Outfit Variable, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Outfit Variable, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
  body:
    fontFamily: "Outfit Variable, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    letterSpacing: "0.025em"
  label:
    fontFamily: "Outfit Variable, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
  figure:
    fontFamily: "JetBrains Mono Variable, monospace"
    fontWeight: 500
    fontFeature: "tnum, lnum"
rounded:
  sm: "0.3rem"
  md: "0.4rem"
  lg: "0.5rem"
  card: "0.7rem"
  pill: "9999px"
spacing:
  row: "8px"
  group: "16px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.lg}"
    height: "40px"
  button-outline:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: "40px"
  button-row-actions:
    backgroundColor: "transparent"
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.md}"
    size: "28px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.card-foreground}"
    rounded: "{rounded.card}"
    padding: "20px"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.lg}"
    height: "36px"
  sidebar-item-active:
    backgroundColor: "{colors.sidebar-accent}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
---

# Design System: Ledgerly — The Quiet Ledger

## Overview

**Creative North Star: "The Quiet Ledger"**

Ledgerly is an operating console for one person's money. The surface is neutral grey and white so
that the only color on screen is color that means something: green for the primary action and for
money in, coral for money out, and a categorical ramp for charts and ledger sections. Figures carry
the identity: every amount is set in a tabular mono face, so columns align like a paper ledger.

The theme is the tweakcn "Better Light Theme Supabase" (neutral greys, Supabase green, Outfit,
0.5rem radius). The shell is a collapsible shadcn sidebar with a sticky page header; content sits in
flat cards and shadcn tables. Density is compact: one control per job, row actions behind a ⋯ menu,
filters as ReUI chips.

**Key Characteristics:**
- Neutral canvas, white cards with a hairline border and one small shadow.
- One accent (Supabase green) for CTAs, the active nav item and focus rings.
- Every money figure in JetBrains Mono with tabular numerals.
- Color is meaning: income green, expense coral, sections and series from `chart-1…6`.
- Light and dark themes (Settings → Appearance; the default follows the system). Dark tokens are
  stepped so each layer is lighter than the one under it: background 0.165 < card 0.205 < popover
  0.235 < muted 0.27 < border 0.32 < input 0.40; dark primary is a lighter green (0.72) with dark text.

## Colors

Achromatic neutrals carry the structure; chroma is reserved for meaning.

### Primary
- **Supabase Green** (`primary`): primary buttons, active sidebar item marker, focus ring, links.

### Secondary
- **Ledger Green** (`positive`): income, gains, positive deltas.
- **Coral** (`negative` / `negative-ink`): expenses, losses, debts. Use `negative-ink` for text on
  light surfaces; plain `negative` for fills and chart series.
- **Amber** (`accent-gold`): attention states and secondary highlights.

### Tertiary
- **Categorical ramp** (`chart-1…6`: mint, blue, violet, amber, teal-green, coral): chart series,
  allocation donuts and the tinted section rows of the accounts ledger.

### Neutral
- **Canvas** (`background`): page background.
- **Paper** (`card`, `popover`): cards, dialogs, menus.
- **Hairline** (`border`, `input`): separators and field strokes.
- **Muted Ink** (`muted-foreground`): secondary text, meta, row-action icons.

### Named Rules
**The Meaning-Only Rule.** A color that is not neutral must answer "what does this mean?": an
action, a direction of money, a category. Decoration stays grey.

**The Ink Rule.** Small coral text always uses `negative-ink` / `destructive-ink` (AA on white);
never write raw hex in components, use tokens or `var(--chart-n)`.

**The Section Tint Rule.** Ledger section rows use a 15–20% tint of their categorical color plus a
solid dot: Liquidity `chart-2`, Credits `chart-4`, Other assets `chart-3`, Debts `negative`.

## Typography

**Display / Body Font:** Outfit Variable (with system-ui)
**Figure Font:** JetBrains Mono Variable (with monospace)

**Character:** a single geometric sans for every word, a single mono for every number. Two faces,
two jobs.

### Hierarchy
- **Headline** (600, 1.25rem): the page `h1` in the sticky header.
- **Title** (600, 1rem): card and dialog titles.
- **Body** (400, 0.875rem, 0.025em tracking): UI text, table cells, descriptions.
- **Label** (500, 0.75rem): meta, field help, counts.
- **Figure** (mono, tabular-nums): every amount, percentage and quantity. `formatMoney` joins the
  number and the currency with a narrow no-break space (U+202F) so figures stay compact.

### Named Rules
**The Tabular Rule.** Any number a user might compare with another number is mono and tabular.

## Layout

- **Shell:** shadcn `Sidebar collapsible="icon"`. Below `md` it is a sheet opened from the header;
  on tablet it starts as an icon rail; on desktop it is expanded. State persists in `sidebar_state`.
- **Header:** sticky, owns the page `h1`, subtitle, page-level controls (period chip, contextual
  **+ Add**) and the notifications bell at the far right. Pages never render their own title.
- **Content:** gaps of 8px inside a row, 16px between groups, 24px between sections. Analytical
  pages use responsive grids; lists are one card holding one table.
- **320px rule:** controls wrap, the page never scrolls sideways; wide tables own their own
  horizontal scroller.

## Elevation & Depth

Flat with one shadow. Cards and popovers use `shadow-sm` (`0 1px 5.5px rgb(0 0 0 / .1)`, the
`.shadow-card` utility) plus a hairline border. Depth between regions comes from the grey canvas
against white cards, not from stacked shadows.

**The One Shadow Rule.** There is exactly one static shadow. No glows, no large ambient shadows,
no blur outside overlays.

## Shapes

Gently rounded: controls at 0.5rem, cards at 0.7rem (`--card-radius`), chips, badges and dots fully
round. Borders are 1px hairlines.

## Components

### Buttons
- **Shape:** 0.5rem radius, 40px default height; `sm`, `xs`, `icon-sm` (36px) for dense rows.
- **Primary:** green fill, white text, one per region.
- **Outline / Ghost:** for secondary actions ("+ Account", "+ Debt") and toolbars.
- **States:** 200ms color transition, focus ring `ring/50`, 1px press offset.

### Row actions
- One ghost ⋯ button per row (`row-actions.tsx`) opening **Edit** and **Delete**; delete always goes
  through a destructive confirm dialog. Clicking the row's name opens Edit too.

### Dialogs and sheets
- One `Dialog` primitive: a bottom sheet below `sm`, a centered panel above it (default `max-w-md`,
  wider only when content needs it) that keeps 1rem from every viewport edge. Header band with title
  and one-line description; a footer only when it holds actions.
- Edit dialogs put the destructive action beside the description (ghost, `negative-ink`), the save
  button at the bottom. Movement forms embedded in a dialog use `EMBEDDED_FORM_CLASS` so fields and
  the sticky save bar run edge to edge and the bar sits on the dialog's bottom edge.
- Pickers inside forms (category, account) are tiles with a primary edge and tint when chosen.

### Cards / Containers
- White, hairline border at 80%, `shadow-card`, 0.7rem radius, 20px padding (16px for `size="sm"`).
- Every card is the same paper card in both themes: no ink (`bg-sidebar`) "spotlight" cards and no
  borderless cards. Emphasis comes from the figure (mono, `text-3xl`) and color on the change.
- The rebalancing card places a plus button labeled “New group” at the top right.
  The pillars card places its “Edit pillars” text link at the bottom right.

### Inputs / Fields
- Card fill (`input/30` in dark), `input` stroke that gets stronger on hover, 0.5rem radius, green
  focus ring. Currency is always a select
  (`currency-select.tsx`: EUR / USD), dates use `DatePicker` (`date-picker.tsx`: input-styled trigger, shadcn Calendar in a popover,
  localized, `min`/`max`/`required` like a date input), phone text inputs ≥ 16px.
- **The Select Label Rule.** A select trigger shows a human label, never the stored key: always
  pass `items` to the Base UI `<Select>` root.

### Filters
- One ReUI `Filters` bar per list; each filter is a chip with an icon to clear it. No loose selects.

### Navigation
- Sidebar items: muted text, active item on `sidebar-accent` with full-strength text. Wealth views
  are a submenu.

### Accounts ledger (signature)
- One card, one shadcn table, no header row: tinted section rows (dot, name, subtotal), then
  account and debt rows with name, note and a mono amount (debts negative in `negative-ink`).
  Values change only through the edit dialog, whose date becomes that day's snapshot.

### Charts
- Recharts (shadcn Chart) and ECharts; series colors from `var(--chart-n)`, `var(--positive)`,
  `var(--negative)`. One compact menu (`chart-menu.tsx`) per chart card; no chip rows on charts.
- Header (`chart-header.tsx`), read top to bottom: muted title with the chart menu (the period, "YTD"; it closes on pick) on
  the same row, the figure, then the change as one sentence ("↗ +25.828 € (+292,64%) da inizio anno")
  with the period in words; no pill badges. The privacy eye lives in the app header; in privacy mode
  every amount and every return or change percent is masked (`PrivateNumber`), allocation weights stay. Areas use a soft gradient fill (no dot patterns), the main series is
  primary green, grid lines are dashed hairlines, bars stay thin (3px radius).
- Multi-series charts carry their key in the header, not inside the plot: `ChartHeader legend` puts a
  swatch, name and current value per series on the right, balancing the figure on the left.
- ECharts draws on canvas and cannot read CSS variables: fonts come from `chartTheme(el)` /
  `chartFonts(el)` and colors are re-resolved when the theme class changes.
- Every ECharts canvas is `aria-hidden`; the wrapper renders the same rows the tooltip shows as an
  `sr-only` table (`evilcharts/ui/chart-data-table.tsx`), formatted with the tooltip formatter.
- Forecast cards (Analysis) follow the same header: the median at the horizon is the figure, the key
  lists actual, median (dashed swatch) and mean (dotted swatch), one row of supporting figures sits
  under the chart and the method is a muted footnote.
- Wide data tables that are not the point of the page (the database explorer) become one card per
  row (field → value) below `md` instead of scrolling sideways.

## Do's and Don'ts

### Do:
- **Do** use tokens (`bg-card`, `text-negative-ink`, `var(--chart-3)`), never raw hex.
- **Do** set every figure in `font-mono` with `tabular-nums`.
- **Do** keep one action control per row: the ⋯ menu.
- **Do** pair every color with a text label.

### Don't:
- **Don't** add free-text currency fields; use `CurrencySelect`.
- **Don't** put editable boxes around values in lists; edit via ⋯ → Edit.
- **Don't** add `dark:` variants for anything a semantic token covers; they are only for raw
  categorical tints (category badges, ledger section rows, ticker type tints).
- **Don't** add a third typeface or a second static shadow.
