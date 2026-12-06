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
| **Wealth** | Accounts, debts, investments and assets (including the asset return matrix), pension funds, target portfolio |
| **Insights** | Overview, net worth, matrices, forecasts, settings — aggregates only: the overview's recent movements and positions need Activity / Wealth read |
| Level per area | No access · Read · Read and write |
| **Deletions** | Off by default; unlocks the delete tools of the areas set to read and write |
| Token expiry | 7, 30, 90 or 365 days (required) |

`tools/list` returns only the tools the scopes allow, and `tools/call` checks them again (a tool
outside them is a JSON-RPC `-32602` error). Read tools carry `readOnlyHint`, edits and deletes
`destructiveHint`, so clients can ask before changing data. Administration (users, database, cron),
passwords, Wallet and push tokens, the MCP switch itself and file imports are not exposed.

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
Rows are kept for 90 days: older ones are pruned the next time the same user calls the endpoint.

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
