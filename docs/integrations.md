# Integrations and imports

[Documentation index](README.md) · [Deployment configuration](deployment.md#environment-configuration)

## Imports

Open **More → Imports** and choose the relevant flow. The current import tools support:

- **Income and expenses:** Budjet exports (UTF-16LE, tab-delimited quoted fields for Type,
  Category, Date, Transaction and Note). Preview the parsed movements, correct categories or
  values and remove unwanted rows before committing.
- **Investment transactions:** CSV/TSV broker-style records with ticker, price, quantity, total,
  date and broker. Map columns and map symbols/accounts to Ledgerly records in the preview.
  The parser supports Italian-formatted numbers and local or ISO dates; this is not a promise
  of compatibility with every broker export.
- **Balance snapshots:** wide CSV/TSV files with a date column and one balance column per
  account or debt. Map columns before committing cash, asset or debt history.

Check the preview and import result against the source records. Importing financial data and
balance history is distinct from connecting directly to a bank.

## iPhone Wallet automation

Settings → Advanced lets each user create one personal integration token for an Apple Shortcuts
Wallet automation. The full secret is returned only when it is generated or rotated; Ledgerly
stores a verifier and only shows the token's short prefix, suffix and creation date afterward.
Treat the secret like a password. Revoke or rotate it in Ledgerly if it is exposed.

The narrow integration endpoint accepts the complete raw Wallet transaction and queues it:

```http
POST /api/integrations/transactions
Authorization: Bearer <personal-token>
Content-Type: application/json
```

When the shared Shortcut asks for the bearer token, enter only the `ledgerly_…` value; it adds the
`Bearer` authorization prefix itself.

The request body is the Shortcut's raw Wallet input; no amount, merchant, category, direction, or
date mapping is required on the phone. Ledgerly persists the request, enqueues it in BullMQ, and a
dedicated worker uses OpenAI Structured Outputs to create the transaction. Repeated identical
payloads are idempotent; callers may also send an `Idempotency-Key` header. The minimal Wallet
`Run Immediately` setup is documented in Settings → Advanced.

The worker extracts the transaction's source currency from the Wallet payload. Foreign amounts are
converted with a date-aware FX rate into the user's base currency before they are
stored; unresolved currencies or unavailable rates follow the import retry/failure path. The raw
Wallet payload remains available for audit and debugging.

After import, Ledgerly stores an in-app notification linked directly to the new transaction. Web
Push is optional: configure `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT`, then enable
notifications in Settings. After enabling them, use **Send test notification** in Settings → Advanced
to verify the complete server-to-browser delivery path. This is Wallet-triggered automation, not bank-account synchronization,
so the backend must be reachable from the iPhone and the authorized amount may differ from the final
amount posted by the card issuer.

The configured model defaults are listed in [Deployment](deployment.md#environment-configuration).
The request is a JSON object with nonempty keys of at most 100 characters and a serialized
length of at most 64,000 characters. A successful handoff returns HTTP **202** with `id`,
`status` and `duplicate`; acceptance does not mean the movement has already been booked.
Invalid tokens return **401**, invalid payloads **400**, and a queue handoff failure **503**.
Explicit idempotency keys are limited to 200 characters and deduplication is per user. Use a
stable key for retries of the same purchase and distinct keys for separate identical purchases.

The worker sends the raw Wallet payload, receipt time, base currency and candidate categories
to OpenAI with `store: false`. Unlike forecast interpretation, this integration transmits raw
purchase information. Enable it only if that data flow is acceptable. Keep tokens in the
Shortcut's private configuration, use HTTPS, and exclude raw payloads and secrets from shared
logs and support reports. The personal token authorizes this import endpoint, not general
administration or interactive sign-in.

## MCP server (AI assistants)

Ledgerly exposes a [Model Context Protocol](https://modelcontextprotocol.io/) server so an AI
assistant such as Claude can read and change a user's data through typed tools:

```http
POST /api/mcp            (Streamable HTTP, stateless, JSON responses)
Authorization: Bearer <MCP token or OAuth access token>
```

Each user turns it on on the **MCP** page (sidebar), which also holds the tokens, the connected
apps and the audit log. While the switch is off, every MCP
token and connected app is refused (403). Two ways to authenticate, with the same permissions:

- **MCP tokens** (`ledgerly_mcp_…`), created on the MCP page, for clients that send a bearer header
  (Claude Code, scripts, Postman).
- **OAuth 2.1**, for clients that sign in themselves (claude.ai and Claude Desktop custom
  connectors, Claude Code without a header): the client registers itself, the user signs in to
  Ledgerly and picks the access on a consent page.

| Setting | Values |
| --- | --- |
| **Activity** | Income and expenses, categories, recurring movements, notifications |
| **Wealth** | Accounts, debts, investments and assets (including the asset and asset return matrices, which name each account and position), pension funds, target portfolio |
| **Insights** | Overview, net worth, cash flow matrix, forecasts, settings — aggregates only: the overview's recent movements and positions need Activity / Wealth read |
| Level per area | No access · Read · Read and write |
| **Deletions** | Off by default; unlocks the delete tools of the areas set to read and write |
| Token expiry | 7, 30, 90 or 365 days (required) |

`tools/list` returns only the tools the scopes allow, and `tools/call` checks them again (a tool
outside them is a JSON-RPC `-32602` error). Read tools carry `readOnlyHint`, edits and deletes
`destructiveHint`, so clients can ask before changing data. Administration (users, database, cron),
passwords, Wallet and push tokens and the MCP switch itself are not exposed.

Results are sized for a model, not for the web app: owner ids, row timestamps and null fields are
left out, and histories (net worth, portfolio, benchmark, balance snapshots, forecast bands) come
one point per period, with `from`, `to` and `interval` arguments (default a month; a year for the
forecast; balance snapshots default to the last 12 months; the benchmark takes only `interval`, its
returns and beta covering the whole history). Numbers keep the database's precision. Movement lists
default to 50 rows. A newer client's `server/discover` probe (2026-07-28) gets the `400` that makes it
fall back to `initialize`; the audit log records it as ok.

### Tools

28 tools, grouped so a model finds the right one: what kind of record a call is about goes in an
argument (`entity`, `kind`, `action`), not in the tool name.

| Area | Level | Tool | Chooses with | Does |
| --- | --- | --- | --- | --- |
| Activity | read | `find_transactions` | filters, or `id` | Movements, newest first; one movement by id |
| Activity | read | `summarize_transactions` | `by`: total · tag | Totals of the movements matching the filters, or their #tags |
| Activity | read | `list_activity` | `entity`: categories · recurring · notifications | Lists |
| Activity | write | `save_activity` | `entity`: transaction · category · recurring | Create (no `id`) or edit (`id`) |
| Activity | write | `mark_notifications_read` | `id` or `all: true` | Mark notifications read |
| Activity | write | `import_transactions_csv` | — | Import movements from a table |
| Activity | delete | `delete_activity` | `entity`: transaction · category · recurring | Delete one record |
| Activity | delete | `delete_unused_categories` | — | Delete the categories no movement uses |
| Wealth | read | `list_wealth` | `entity`: accounts · debts · holdings · assets · pension_funds · rebalance_groups · pillars | What the user owns and owes now |
| Wealth | read | `list_investment_transactions` | filters | Buys and sells |
| Wealth | read | `wealth_history` | `entity`: account_snapshots · debt_snapshots · portfolio | Balances and portfolio over time |
| Wealth | read | `holdings_benchmark` | — | Portfolio against its benchmark |
| Wealth | read | `holding_returns` | — | Return of each position |
| Wealth | read | `wealth_matrix` | `kind`: assets · returns | Month-by-row tables |
| Wealth | read | `search_assets` | — | Search the market for an asset |
| Wealth | write | `save_wealth` | `entity`: account · debt · holding · investment_transaction · rebalance_group | Create or edit |
| Wealth | write | `set_pillar` | `position` 1–4 | Configure a pillar |
| Wealth | write | `save_asset` | `action`: track_market · create_manual · rename · set_price | Track, rename or reprice an asset |
| Wealth | write | `save_pension` | `entity`: fund · valuation · contribution · unit_price | Create or edit a fund and its records |
| Wealth | write | `import_wealth_csv` | `kind`: investment_transactions · balance_snapshots · pension_contributions · pension_valuations · pension_unit_prices | Import rows from a table |
| Wealth | delete | `delete_wealth` | `entity` (12 kinds) | Delete one record |
| Wealth | delete | `delete_balance_history` | `target`: account_category · all_debts | Delete a whole balance history |
| Insights | read | `get_dashboard`, `net_worth_history`, `cashflow_matrix`, `get_analysis`, `get_settings` | — | Aggregates |
| Insights | write | `refresh_analysis` | — | Queue a new forecast |

Writes take the record in `data`. Its schema describes every field: what it means, its limits, which
kind of record it belongs to and whether a new record needs it. A field of another kind of record is
refused by name instead of being ignored, and nothing is written; so is an argument the chosen kind
does not use (a filter it would ignore) and a date that is not a real `YYYY-MM-DD` day, also inside a
list (`2026-02-31`, a number or a time are refused; `null` is accepted where the field can be cleared).
Editing changes only the fields sent, except a buy or sell, which is replaced whole. A client that
connected before the tools were grouped has to refresh its list (reconnect the connector) to see them;
until it does, the former per-route names (`list_transactions`, `create_transaction`, …) keep
answering without being listed, with the scopes of the tool that now holds them and the same checks.
They answer in the new, smaller shapes (balance histories sampled per month over the last 12 months
unless `from`/`to` are given); the two movement lists keep their former defaults (100 movements,
every buy and sell). The asset
matrix is Wealth under either name: a token with only Insights no longer reaches it.

### CSV imports

`import_transactions_csv` and `import_wealth_csv` take the table as text in `csv`: a header row with
the column names (any case), then one row per record, separated by commas, semicolons or tabs; a cell
holding the separator goes in double quotes. Dates are `YYYY-MM-DD` (`DD/MM/YYYY` is read too),
numbers `1234.56` without thousands separators (`1234,56` when the separator is not a comma; amounts
of money with at most two decimals), an empty cell is no value. A column the import does not have is
refused by name, so a misspelt header never drops its values. Every line is checked first: if one is
wrong nothing is written and the answer lists `line N: why` (up to 20). Up to 5000 rows per call
(20,000 cells for balances), 600 for the pension tables. The same table can be sent again.

Movements, buys and sells and balances go through the import paths of the web app; the three pension
tables are each saved in one transaction, all rows or none. Balances are applied day by day and buys
and sells are inserted before the positions are recomputed: if the database fails halfway, send the
table again (the days are replaced; the positions of every asset in the table are recomputed, also
when all its rows are already there).

| Tool · `kind` | Columns (**required**) | Sent again |
| --- | --- | --- |
| `import_transactions_csv` | **date**, **amount** (positive), **direction** (INCOME or EXPENSE), category (name; created when missing), note (#words are tags) | Equal rows are skipped |
| `investment_transactions` | **date**, **side** (BUY or SELL), **asset** (symbol or id of a tracked asset), **account** (name or id), **quantity**, **price**, fee, note | A row with the same asset, date, side, quantity and price is skipped |
| `balance_snapshots` | **date**, then one column per account or debt, headed by its name or id; a cell is the balance (negative when overdrawn) or the amount owed (no minus sign) that day; not in the future | The date is replaced |
| `pension_contributions` + `fundId` | **date**, tfr, employee, employer (at least one above 0), note | A row is skipped once for each recorded contribution with the same date, amounts and note |
| `pension_valuations` + `fundId` | **date**, **value**, units, note | The date is replaced |
| `pension_unit_prices` + `fundId` | **date**, **price** (at most 6 decimals) | The date is replaced |

```csv
date,amount,direction,category,note
2026-01-31,12.50,EXPENSE,groceries,weekly shop #family
2026-01-27,2100,INCOME,salary,
```

```csv
date,side,asset,account,quantity,price,fee,note
2026-01-15,BUY,VWCE.DE,Directa,3,128.70,1.50,monthly plan
```

```csv
date,Banca Intesa,Revolut,Mutuo casa
2026-01-31,5400.00,850.00,98000
2026-02-28,5650.20,,97500
```

A pension fund is created first (`save_pension`, `entity: fund`); its id (`list_wealth`,
`entity: pension_funds`) is the `fundId` of the three pension tables:

```csv
date,tfr,employee,employer,note
2026-01-31,152.30,45.00,45.00,January payslip
```

```csv
date,value,units,note
2026-01-31,25430.12,1012.4567,member area
```

```csv
date,price
2026-01-31,25.118
2026-02-28,25.304
```

### MCP tokens

The full secret is shown once, when the token is created or rotated; Ledgerly stores only its
SHA-256 and shows the prefix, suffix, scopes, expiry, last use and client afterward. Rotating gives
a new secret with the same scopes and a fresh expiry of the same length; revoking stops the token
at once. Expired tokens are refused (401).

### OAuth

Discovery follows the MCP authorization spec: a request without credentials gets `401` with
`WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource/api/mcp"`,
which points at the authorization server (`/api/auth`, metadata at
`/.well-known/oauth-authorization-server/api/auth`). Clients register dynamically as public
clients, use the authorization code flow with PKCE (S256) and send `resource=<origin>/api/mcp`.

- The consent page (`/oauth/consent`) offers only what the app asked for; the user can lower each
  area and refuse deletions. The app name is self-reported, so the page also shows the callback host.
- Access tokens are opaque (stored hashed), last one hour and renew with a 30-day refresh token.
  Every MCP request checks the token against the user's **current** consent, so narrowing or
  disconnecting applies at once.
- **MCP → Connected apps** lists each app with its access; **Disconnect** deletes
  its consent, access and refresh tokens and any authorization code not yet exchanged.

### Audit log

Every MCP message is recorded (audit log at the bottom of the **MCP** page): time, method, tool, arguments,
outcome (ok / error / denied), HTTP status, duration, response size, token or app, auth method,
client name and version, IP address, `X-Forwarded-For`, user agent, origin and protocol version.
Refused requests of a known token or app are logged too; unknown credentials go to the server log.
Rows are kept for 90 days: older ones are pruned on one of the user's calls, at most once every 24 hours.

Limits: bodies over 1 MiB and batches over 50 messages get `413`; a browser `Origin` other than
the Ledgerly frontend gets `403`; `GET /api/mcp` (no server-initiated stream) gets `405`.

### Connect Claude

- **Claude Code with a token**: copy the command shown under the new token, or run

  ```bash
  claude mcp add --transport http ledgerly https://<your-ledgerly-host>/api/mcp --header "Authorization: Bearer ledgerly_mcp_…"
  ```

- **Claude Code with OAuth**: `claude mcp add --transport http ledgerly https://<your-ledgerly-host>/api/mcp`,
  then `/mcp` → Authenticate; sign in and approve in the browser.
- **claude.ai / Claude Desktop**: Settings → Connectors → Add custom connector, URL
  `https://<your-ledgerly-host>/api/mcp`. Ledgerly must be reachable from the internet for claude.ai.
- **ChatGPT**: with Developer mode on, create an app (connector) with the same URL and OAuth. The
  form asks for the name, description and icon itself and does not read them from the server: use
  "Ledgerly", the description below and `https://<your-frontend-host>/icons/icon-512.png`.

The server announces itself to clients that do read it (`initialize` → `serverInfo`): title
"Ledgerly", the description "Personal finances: income and expenses, accounts, debts, investments,
pension funds, net worth and cash flow.", the web app's address and its 192 and 512 px icons.

Then ask, for example, "How much did I spend on travel this year?" or "Record a 12.50 € lunch today".

Behind a reverse proxy, forward `/.well-known/oauth-protected-resource/*` and
`/.well-known/oauth-authorization-server/*` on the API origin to the backend, as well as `/api/*`.

### Test locally with Postman

[`docs/postman/`](postman/) holds a collection and a `Ledgerly local` environment for the dev
stack (`bun run dev`, API on `:3001`, frontend on `:3000`). Import both and select the environment;
the collection overview lists the steps.

1. Fill `email` and `password` (current value only, so they stay on your machine).
2. Folders **0–2** (Runner): discovery, sign-in, MCP switch, token creation, then the MCP session
   with the bearer token — `initialize`, `tools/list`, reads, a write, and the expected `405` and `-32602`.
3. Folder **3**: dynamic client registration (stores `oauthClientId`).
4. Folder **4** → Authorization → **Get New Access Token**: Ledgerly's login and consent pages open
   in Postman; approve, **Use Token**, then run the folder.

Both runs show up in the MCP page's audit log, with auth method `token` and `oauth`.

## Notification troubleshooting

If the in-app notification exists but push does not arrive, check browser notification permission,
the saved subscription and the matching VAPID configuration on backend and worker. Test with
**Send test notification** in Advanced settings. If no transaction appears, check worker and
queue health before retrying; retain the same idempotency key for the same input.
