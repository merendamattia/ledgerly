<div align="center">
  <img src="images/logo.png" alt="Ledgerly logo" width="180" height="180" />
  <h1>Ledgerly</h1>
  <p><strong>Self-hosted personal net worth &amp; expense tracker</strong><br/>
  Assets, investments and cash flow in one place.</p>
</div>

Ledgerly helps you understand what you own, what you owe and where your money goes.
It brings accounts, investments, income and expenses into a personal financial overview
that you run on your own server. Use it if you want to keep your financial records together
and follow changes over time, on a phone or desktop browser.

<p align="center">
  <img src="images/ad.webp" alt="Ledgerly Cash Flow, Wealth and Overview views on desktop with Activity on mobile" width="900" />
</p>

## Find your way around

- **Overview** brings together net worth, allocation, liquidity and recent movements so you
  can see your financial position at a glance.
- **Wealth** follows assets and investments, their value and performance. **Portfolio** holds
  holdings by ticker, purchases and sales, allocation, your four pillars and rebalancing targets;
  **Accounts** keeps cash accounts, other assets and debts; **Pension** tracks pension funds.
- **Cash Flow** shows income, expenses, category breakdowns and savings over time, helping
  you see how spending affects what you keep.
- **Activity** lets you find and edit movements by period, category and tags. Set up recurring
  income or expenses for regular payments and review upcoming movements.

Everything sits in a sidebar that folds to icons on larger screens and opens as a sheet on
phones. Under **Workspace**, use **Analysis** to explore financial forecasts over 1–20 years,
**Matrices** to compare asset values, returns and cash flow across periods, and **Imports** to
bring in existing records. Forecasts are estimates, not guarantees or financial advice.

Bring existing records through the supported transaction, investment and balance-history
[imports](docs/integrations.md#imports). An optional iPhone Wallet automation records purchases
and sends an in-app notification; browser push notifications are also available when configured.
Wallet automation requires an OpenAI connection. See the [integration guide](docs/integrations.md)
for setup, privacy details and limitations.

## Start using Ledgerly

Ledgerly is self-hosted: you or an administrator install and maintain an instance, then sign in
through a browser. Public registration is disabled. Administrators create member logins, each
with independent financial data, categories and settings. The interface supports English and Italian.

Follow [Getting started](docs/getting-started.md) for installation options and your first accounts
and movements. For a production instance, use the [deployment guide](docs/deployment.md).

## Documentation and project

- [Documentation index](docs/README.md) — user guides, integrations and operations.
- [Development](docs/development.md) and [Contributing](CONTRIBUTING.md) — setup, checks and pull requests.
- [Architecture](docs/architecture.md) — how the application fits together.
- [Product principles](PRODUCT.md) and [Design system](DESIGN.md) — product and interface decisions.
- [Changelog](CHANGELOG.md) and [Code of Conduct](CODE_OF_CONDUCT.md).
