## [2.10.6](https://github.com/merendamattia/ledgerly/compare/v2.10.5...v2.10.6) (2026-12-25)


### Bug Fixes

* **cashflow:** deduct investments from net savings ([2b3284b](https://github.com/merendamattia/ledgerly/commit/2b3284be3d5c08bb7c4166ed3203a35782945eca)), closes [#104](https://github.com/merendamattia/ledgerly/issues/104)
* **frontend:** use one net savings formula in overview and matrices ([56ea7d7](https://github.com/merendamattia/ledgerly/commit/56ea7d78988a93ba79bc6f24a62cca71d2fb4506)), closes [#104](https://github.com/merendamattia/ledgerly/issues/104)

## [2.10.5](https://github.com/merendamattia/ledgerly/compare/v2.10.4...v2.10.5) (2026-12-19)


### Bug Fixes

* **frontend:** keep position columns from overlapping on tablets ([ffbacb3](https://github.com/merendamattia/ledgerly/commit/ffbacb30b0281f2be329656879c4ac7023b514e7))
* **frontend:** make rebalance and MCP rows and the user directory keyboard accessible ([ebf7f5c](https://github.com/merendamattia/ledgerly/commit/ebf7f5cda04bf456fd1419b157f1bd7d1b0866c4))
* **frontend:** preserve accessible feedback with reduced motion ([b77f0ca](https://github.com/merendamattia/ledgerly/commit/b77f0ca4fb3353612fd1b21c113c98e5eecd4e10))
* **frontend:** restore original rebalance dialog and image rendering ([018bc9d](https://github.com/merendamattia/ledgerly/commit/018bc9d924e989a16207ee2243ddfc95067cc6dc))


### Performance Improvements

* **frontend:** trim unused filter modules and tracked assets ([9d8855a](https://github.com/merendamattia/ledgerly/commit/9d8855a7c07f0a17287fbe64a104cb021c9a0a30))
* remove Analysis and slim production images ([946463a](https://github.com/merendamattia/ledgerly/commit/946463ac2c37a60d0ab445c7d6712728d68a2b15))
* **wealth:** load active views only and streamline daily history ([40fb342](https://github.com/merendamattia/ledgerly/commit/40fb342ce70d6321f7567b1497c1876dcf9a02f0))

## [2.10.4](https://github.com/merendamattia/ledgerly/compare/v2.10.3...v2.10.4) (2026-12-13)


### Bug Fixes

* **release:** announce the deployed release notes ([cb57ccf](https://github.com/merendamattia/ledgerly/commit/cb57ccf8c34020f4afcfd2b073728eee3d421e0d)), closes [#101](https://github.com/merendamattia/ledgerly/issues/101)


### Performance Improvements

* **cache:** invalidate cached responses per table and user ([b33a8d9](https://github.com/merendamattia/ledgerly/commit/b33a8d9067b3bc80a7933976166ca56c90e52985))
* **release:** read the deployed release notes once per process ([57c6743](https://github.com/merendamattia/ledgerly/commit/57c6743ec0f2441933bcbc61e7af61ab7e80eac8))

## [2.10.3](https://github.com/merendamattia/ledgerly/compare/v2.10.2...v2.10.3) (2026-12-08)


### Bug Fixes

* **accounts:** show the last distinct balance change ([c2d772b](https://github.com/merendamattia/ledgerly/commit/c2d772b4603662a7d192de288b8c9e9277e0f09c))

## [2.10.2](https://github.com/merendamattia/ledgerly/compare/v2.10.1...v2.10.2) (2026-12-08)


### Bug Fixes

* **accounts:** show the last modification date ([044d329](https://github.com/merendamattia/ledgerly/commit/044d3292aaa2c132fd877d0d77e077bd21dbffa4))

## [2.10.1](https://github.com/merendamattia/ledgerly/compare/v2.10.0...v2.10.1) (2026-12-07)


### Bug Fixes

* **ui:** improve mobile finance controls and cash flow readability ([4c966ec](https://github.com/merendamattia/ledgerly/commit/4c966ec8b465519b59d54b30070d9644fa191e2c))

# [2.10.0](https://github.com/merendamattia/ledgerly/compare/v2.9.0...v2.10.0) (2026-12-06)


### Bug Fixes

* **backend:** a debt written as a negative number is imported as the amount owed ([732aa9c](https://github.com/merendamattia/ledgerly/commit/732aa9cf8ddf8c1d88f537a5ac46db541980671b))
* **backend:** imports sent again repair what a failure left behind ([7dfa27e](https://github.com/merendamattia/ledgerly/commit/7dfa27e1ab872694cd506fd994fe1dd498511a6b))
* **frontend:** a tagged movement shows only its tag chips ([5f08699](https://github.com/merendamattia/ledgerly/commit/5f086990bec8e2c4ce1ee3f1d09689c2168ba9a2)), closes [#tags](https://github.com/merendamattia/ledgerly/issues/tags)
* **frontend:** keep the divider of the last row when a list fits again ([132eee5](https://github.com/merendamattia/ledgerly/commit/132eee5b623146c392099d9954a83f6ca660a38c))
* **frontend:** mobile layout of overview, wealth, transactions and MCP pages ([9edddbb](https://github.com/merendamattia/ledgerly/commit/9edddbb289bf882d4e1f033814ac3ab9f7c142bd)), closes [#tags](https://github.com/merendamattia/ledgerly/issues/tags)
* **frontend:** review follow-ups on notes, class sorting and the audit time ([5dedeed](https://github.com/merendamattia/ledgerly/commit/5dedeed2482e9f6c1fd353aa135437b413129661))
* **mcp:** former tool names keep answering after the catalogue change ([3038fe1](https://github.com/merendamattia/ledgerly/commit/3038fe118588c3af02ac5b6a45f568ce5000472b))
* **mcp:** refuse what a write would misread, found by independent review ([fb30e9f](https://github.com/merendamattia/ledgerly/commit/fb30e9f7a97b5b37ba7202ef9c85f479c57faa07))
* **mcp:** second review pass on imports and former tool names ([02d5285](https://github.com/merendamattia/ledgerly/commit/02d5285535daa9653d6960c9ec20ac1ba1d0d4cb))


### Features

* **backend:** import pension contributions and valuations in one transaction ([a6b7028](https://github.com/merendamattia/ledgerly/commit/a6b702883516a4bd75a1ceaadbaaff12522ea18a))
* **mcp:** 28-tool catalogue, CSV imports and model-sized results ([edc6978](https://github.com/merendamattia/ledgerly/commit/edc69785df4303746c87d8809d2a0e91a433ef5a))
* **mcp:** the server announces its title, description and icon ([4bf0cbe](https://github.com/merendamattia/ledgerly/commit/4bf0cbeab36810dc28fe439e85bcb1c89b3275e9))

# [2.9.0](https://github.com/merendamattia/ledgerly/compare/v2.8.0...v2.9.0) (2026-12-06)


### Bug Fixes

* **mcp:** prune audit log rows older than 90 days ([2bc7217](https://github.com/merendamattia/ledgerly/commit/2bc721778f15a7f13f2e9199db849eb33252561b))


### Features

* **frontend:** one MCP page for settings, apps and audit log ([fab1df1](https://github.com/merendamattia/ledgerly/commit/fab1df19dca92125d1b33b273e6bd64ad0254bba))
* MCP server with scoped tokens, OAuth 2.1 and audit log ([7706a62](https://github.com/merendamattia/ledgerly/commit/7706a62a97772839a1c2391789a8152400a0c6d1)), closes [#92](https://github.com/merendamattia/ledgerly/issues/92)


### Performance Improvements

* **mcp:** optimisation, hardening and Coolify pass ([fc63648](https://github.com/merendamattia/ledgerly/commit/fc636487851cbb9cb10378a00c093767d5370d0d))

# [2.8.0](https://github.com/merendamattia/ledgerly/compare/v2.7.0...v2.8.0) (2026-12-05)


### Bug Fixes

* **backend:** invalidate the response cache on every Prisma write ([a5e2ed5](https://github.com/merendamattia/ledgerly/commit/a5e2ed528c43cbf499f0355442139c341f24966b))
* **backend:** keep the CSV calendar day when importing snapshots ([a2a2d0b](https://github.com/merendamattia/ledgerly/commit/a2a2d0b335e17d11e49a079a7baf4d6293d2d492))
* **frontend:** "Rebalance now" as a text action in the card header ([4a43225](https://github.com/merendamattia/ledgerly/commit/4a43225fb160640d297bb1da968a495f0e19d3fa))
* **frontend:** brand-green round avatar with initials in the sidebar footer ([572e31f](https://github.com/merendamattia/ledgerly/commit/572e31f3387d93f7f111b72c927ac66f919e7b6e))
* **frontend:** cash flow trend range, net savings split bar, sankey label spacing ([b72b6e7](https://github.com/merendamattia/ledgerly/commit/b72b6e780a97fab5bb2f3caca1b40fb2131de46b))
* **frontend:** collapsed sidebar group label no longer blocks the item above ([906fd3e](https://github.com/merendamattia/ledgerly/commit/906fd3eead46034f6e9f11667a53367bedee1cd7))
* **frontend:** ledger column order and larger section rows ([dae3f49](https://github.com/merendamattia/ledgerly/commit/dae3f49aa29e59faab15640146f58e17e12a5194))
* **frontend:** one chip per filter field, chips as tall as the bar buttons ([f86a01b](https://github.com/merendamattia/ledgerly/commit/f86a01b60c9709ee14260ca83283106710feda5f))
* **frontend:** pillar rows share the card's spare height ([1a13d18](https://github.com/merendamattia/ledgerly/commit/1a13d18bf2538ca4980c837f7341d037bf973db7))
* **frontend:** readable chart change line, logical cash flow periods, green CI ([5e408d1](https://github.com/merendamattia/ledgerly/commit/5e408d14f79d2bcd2c430f49ea1e7c726247a31b))
* **frontend:** say what the ledger change and trend measure ([6da3be9](https://github.com/merendamattia/ledgerly/commit/6da3be95727e4ee3d9afa337332d9245f9a8a341))
* **frontend:** separate surfaces and raise control contrast ([b25f1db](https://github.com/merendamattia/ledgerly/commit/b25f1dbc8d952b887b03b0f61ddb4812e62de80a)), closes [#91](https://github.com/merendamattia/ledgerly/issues/91)
* **frontend:** shadcn tooltips instead of native titles, drop the sankey legend ([a905235](https://github.com/merendamattia/ledgerly/commit/a905235d330b8c210ec31d62a285ea334a822af1))
* **frontend:** year-long KPI trends and recent cards that fill their height ([e398f80](https://github.com/merendamattia/ledgerly/commit/e398f80fc81c756e84bde899a77967b6b81cfd0f))
* income notifications, trend range on phones, debt submit label ([bf862ab](https://github.com/merendamattia/ledgerly/commit/bf862ab0eafbd75025e5844a9ad4b8d48cd9e738))


### Features

* apply the tweakcn Supabase theme and add the ReUI registry ([7b13f80](https://github.com/merendamattia/ledgerly/commit/7b13f80184c5eb4711b3c2790a447b0745422c41)), closes [#91](https://github.com/merendamattia/ledgerly/issues/91)
* **backend:** serve authenticated reads from a Redis response cache ([5e69417](https://github.com/merendamattia/ledgerly/commit/5e69417e07e033343a9ccce5d6c5363623364903))
* **backend:** snapshot account and debt values on every edit ([93de3bb](https://github.com/merendamattia/ledgerly/commit/93de3bb0e51937ca4665e5984d0ab790aca220b0))
* **frontend:** cash flow period as a page filter chip, currency as a select ([ca4b39a](https://github.com/merendamattia/ledgerly/commit/ca4b39af897a9ba327a324b59dcd58b98589b236)), closes [#91](https://github.com/merendamattia/ledgerly/issues/91)
* **frontend:** cash flow period by kind with quarters and a month picker; legends use the space they have ([e13917b](https://github.com/merendamattia/ledgerly/commit/e13917b6277a1ebe494ff3353d571c216350c5d8))
* **frontend:** chart data for screen readers, phone-friendly database rows ([f4a0267](https://github.com/merendamattia/ledgerly/commit/f4a0267c353b5a3c03ff83978044925ae8c5851c))
* **frontend:** collapsible sidebar shell and shared Segmented control ([090f39a](https://github.com/merendamattia/ledgerly/commit/090f39ad5418fc1ee0f1efe756d34f811d5d166d)), closes [#91](https://github.com/merendamattia/ledgerly/issues/91)
* **frontend:** date picker, forecast cards, privacy for percents ([0049ba3](https://github.com/merendamattia/ledgerly/commit/0049ba3aaeafb082ffa35a60b00772e7112d4900))
* **frontend:** download the cash flow sankey as an image, "Last year" preset ([a1287da](https://github.com/merendamattia/ledgerly/commit/a1287dac46a916884387d53981742a418e9039f2))
* **frontend:** ledger columns for trend, last snapshot and change ([45c8896](https://github.com/merendamattia/ledgerly/commit/45c889669bf5acdadec39131a4ea64cc84c031ea))
* **frontend:** light and dark themes, reworked dialogs, mobile fixes ([ca66c59](https://github.com/merendamattia/ledgerly/commit/ca66c598ffa3afe58b9cf9d064beb89780d81a6a))
* **frontend:** one accounts ledger, row menus, currency select, full i18n ([5aace24](https://github.com/merendamattia/ledgerly/commit/5aace241a246e6aaa9d78fe4055b64d01dc269d0))
* **frontend:** one compact menu per chart instead of in-card switches ([adc5ed9](https://github.com/merendamattia/ledgerly/commit/adc5ed9e2aee8694b79e0799daef01719c00a238)), closes [#91](https://github.com/merendamattia/ledgerly/issues/91)
* **frontend:** redesign the pillars card as one composition bar and a pillar list ([8c3a68c](https://github.com/merendamattia/ledgerly/commit/8c3a68cba12f9c1ae374de4a3cb940d432686903))
* **frontend:** ReUI filter bar on Activity ([585ba13](https://github.com/merendamattia/ledgerly/commit/585ba1369d34ce3acd0a3e0ff114c0e5c67bfb70)), closes [#91](https://github.com/merendamattia/ledgerly/issues/91)
* **frontend:** show each account's last snapshot date ([e31e7a7](https://github.com/merendamattia/ledgerly/commit/e31e7a781ce8948908d3f65e46ab268ccc98a89d))
* **frontend:** text search as a filter chip, cleaner header ([6aa7247](https://github.com/merendamattia/ledgerly/commit/6aa724717145967909f9fd4815b90da33d567026)), closes [#91](https://github.com/merendamattia/ledgerly/issues/91)
* **frontend:** type and period as filter chips on Activity ([6750f3c](https://github.com/merendamattia/ledgerly/commit/6750f3c84edbaf8c916f5f7293d46599197c0cf4)), closes [#91](https://github.com/merendamattia/ledgerly/issues/91)
* **frontend:** wealth submenu in the sidebar and a reworked notification panel ([0b344c6](https://github.com/merendamattia/ledgerly/commit/0b344c614d9eecb56c2dc4ef29363707b4685716)), closes [#91](https://github.com/merendamattia/ledgerly/issues/91)

# [2.7.0](https://github.com/merendamattia/ledgerly/compare/v2.6.0...v2.7.0) (2026-12-05)


### Bug Fixes

* keep chart legends clear of axis labels and align pension fields ([b76f850](https://github.com/merendamattia/ledgerly/commit/b76f850fa2d0ee78f6534486a48acf0409884ade))
* stack pension contribution amounts in the dialog ([7ad896a](https://github.com/merendamattia/ledgerly/commit/7ad896ac53ef6fa5e29a44c52d2134be533f3680))


### Features

* compact pension view with period filters and capped lists ([d9aa580](https://github.com/merendamattia/ledgerly/commit/d9aa58050b4677c736df37459fb82c2db5ca4bbd))
* mark pension value to the latest unit price ([5b466cb](https://github.com/merendamattia/ledgerly/commit/5b466cbf9e7eef979ba21cf3776bdf3dba4846e1))
* track pension compartment unit values and returns ([836b7e6](https://github.com/merendamattia/ledgerly/commit/836b7e66d154b57e31eeb5370baffc2d78e473a6)), closes [#86](https://github.com/merendamattia/ledgerly/issues/86)
* track pension funds with manual valuations and contributions ([e4b1e3f](https://github.com/merendamattia/ledgerly/commit/e4b1e3f23fe45dc975a6a90bec7b285f489815b9)), closes [#86](https://github.com/merendamattia/ledgerly/issues/86)

# [2.6.0](https://github.com/merendamattia/ledgerly/compare/v2.5.2...v2.6.0) (2026-12-05)


### Features

* sort lists and matrices alphabetically, trim API cost ([85d1fb7](https://github.com/merendamattia/ledgerly/commit/85d1fb7577e99c48c689998a87d2655e5a7e06e0))

## [2.5.2](https://github.com/merendamattia/ledgerly/compare/v2.5.1...v2.5.2) (2026-11-01)


### Bug Fixes

* **matrix:** prevent sticky header bleed-through ([52eb4ca](https://github.com/merendamattia/ledgerly/commit/52eb4ca2fdb975e15dda2991813a1f0fac5dc9ac)), closes [#79](https://github.com/merendamattia/ledgerly/issues/79)
* **recurring:** preserve booked history ([0facbd1](https://github.com/merendamattia/ledgerly/commit/0facbd15bd31a8df995913ec79f8484bcaac63b9)), closes [#81](https://github.com/merendamattia/ledgerly/issues/81)

## [2.5.1](https://github.com/merendamattia/ledgerly/compare/v2.5.0...v2.5.1) (2026-10-03)


### Bug Fixes

* **analysis:** correct returns and contributions ([69d1675](https://github.com/merendamattia/ledgerly/commit/69d16754a77630603b41574b99e35f9e29d2d78c))

# [2.5.0](https://github.com/merendamattia/ledgerly/compare/v2.4.0...v2.5.0) (2026-09-14)


### Bug Fixes

* **analysis:** correct fees, recovery, and privacy ([6b6e5bf](https://github.com/merendamattia/ledgerly/commit/6b6e5bf77d98849ef64b0ded20702cbed406310f))
* **analysis:** correct forecast inputs and chart series ([3e74188](https://github.com/merendamattia/ledgerly/commit/3e741882ffcb5b353909779d5b76e263f18c19dd))
* **analysis:** gate market returns by coverage ([8a9f685](https://github.com/merendamattia/ledgerly/commit/8a9f685e65f0a093578470a6839df4b0e0043db2))
* **analysis:** handle invalid returns and failed generation ([1669f5d](https://github.com/merendamattia/ledgerly/commit/1669f5d375514b0d2680e3d5300373b8d961bebc))
* **analysis:** preserve returns and completed claims ([d257ae9](https://github.com/merendamattia/ledgerly/commit/d257ae986a08065332c4e5e2e2067b8433090822))
* **analysis:** recover forecast jobs and contributions ([962e3be](https://github.com/merendamattia/ledgerly/commit/962e3becc0fae9c58ea4fe4ecd93e5a0daf08d57))
* **analysis:** reject misleading sparse forecasts ([eacb3f8](https://github.com/merendamattia/ledgerly/commit/eacb3f8700436beef0379263093909d2f7d9059f))
* **analysis:** scope forecast evidence to current data ([459199d](https://github.com/merendamattia/ledgerly/commit/459199d6eafb0b2b09d93fe79cc9aa86e7d403eb))
* **analysis:** separate fallback investment returns ([d40b126](https://github.com/merendamattia/ledgerly/commit/d40b126a2a610c78f6a175f3f071d0d1f70dfc9f))
* **integrations:** accept copied bearer token ([2b79297](https://github.com/merendamattia/ledgerly/commit/2b79297a80546eedcf8959314680fc88226bf4b2))
* **integrations:** add role-neutral Wallet diagnostics ([0596759](https://github.com/merendamattia/ledgerly/commit/05967595e12ccd79f057c7e1b1e27df70829a049))
* **integrations:** classify malformed Wallet JSON ([e3d1e34](https://github.com/merendamattia/ledgerly/commit/e3d1e349465ae81df68a6080aa9842c3d71c438b))


### Features

* **activity:** show insights for tag filters ([4c7cf5e](https://github.com/merendamattia/ledgerly/commit/4c7cf5e28b855963f92082fa3502e4bacb1f2f4b))
* **analysis:** add proactive financial forecasting ([8227d08](https://github.com/merendamattia/ledgerly/commit/8227d08a4dddcc5bdd4c9ec2dc68badefa61f4e4))
* **wallet:** convert foreign Wallet amounts ([38ab106](https://github.com/merendamattia/ledgerly/commit/38ab1067c9e6b826631c4b275622b156f1e6c9f7)), closes [#62](https://github.com/merendamattia/ledgerly/issues/62)

# [2.4.0](https://github.com/merendamattia/ledgerly/compare/v2.3.2...v2.4.0) (2026-09-09)


### Bug Fixes

* **integrations:** accept copied bearer token ([eaa9c87](https://github.com/merendamattia/ledgerly/commit/eaa9c87fd1034ca9b2f9baf24a6dc9708d0ccd6b))
* **integrations:** add role-neutral Wallet diagnostics ([5644c60](https://github.com/merendamattia/ledgerly/commit/5644c6081c775db1d4587512662a03ee8cecf20f))
* **integrations:** classify malformed Wallet JSON ([b6dc6f1](https://github.com/merendamattia/ledgerly/commit/b6dc6f10eec2f9251a12058e1f07b17f7c185c55))


### Features

* **wallet:** convert foreign Wallet amounts ([5687b69](https://github.com/merendamattia/ledgerly/commit/5687b6901d0fbaea38d276f656011d87e0402b67)), closes [#62](https://github.com/merendamattia/ledgerly/issues/62)

## [2.3.2](https://github.com/merendamattia/ledgerly/compare/v2.3.1...v2.3.2) (2026-09-02)


### Bug Fixes

* **frontend:** update Shortcut link ([c5a7c3f](https://github.com/merendamattia/ledgerly/commit/c5a7c3fd95a9dca527b24fdd0c1695a100db1137))

## [2.3.1](https://github.com/merendamattia/ledgerly/compare/v2.3.0...v2.3.1) (2026-09-02)


### Bug Fixes

* **deploy:** include Wallet catalogs ([6fcca62](https://github.com/merendamattia/ledgerly/commit/6fcca6262efee7cc5dde9c8c6d358618ea6921ae))

# [2.3.0](https://github.com/merendamattia/ledgerly/compare/v2.2.0...v2.3.0) (2026-09-02)


### Bug Fixes

* **charts:** darken loading labels ([bb8e6f7](https://github.com/merendamattia/ledgerly/commit/bb8e6f75651b1a27d8833ea45498f710d5730c3d))
* **frontend:** keep segmented labels visible ([2d63ffe](https://github.com/merendamattia/ledgerly/commit/2d63ffe584f9b00c0510aa4051178a0e1b3ad4d7))
* **i18n:** synchronize localized output ([bf36e5d](https://github.com/merendamattia/ledgerly/commit/bf36e5d5055e1697f25548af1ea7942deaa096b6))
* **settings:** size Wallet automation preview ([e7cff99](https://github.com/merendamattia/ledgerly/commit/e7cff9976d222466b2e10a77b213d3d2b020cc44))
* **wallet:** recover queued imports ([32a2654](https://github.com/merendamattia/ledgerly/commit/32a2654ec1697e4d051e681935f1e38dea69ab95))


### Features

* **docs:** add guidelines for internationalization in agent rules ([2fc123c](https://github.com/merendamattia/ledgerly/commit/2fc123cdba5d6ddc8113e0249a59fa051e4aa997))
* **integrations:** simplify Apple Pay flow ([36bed6d](https://github.com/merendamattia/ledgerly/commit/36bed6d0e3d4eed211c797d961f39c00de16a02c))
* **integrations:** simplify Wallet setup ([f57a7af](https://github.com/merendamattia/ledgerly/commit/f57a7af8d4365c726247b7dcf82e47b4126d951b))

# [2.2.0](https://github.com/merendamattia/ledgerly/compare/v2.1.1...v2.2.0) (2026-09-01)


### Bug Fixes

* **frontend:** contain mobile account layouts ([8e5f94d](https://github.com/merendamattia/ledgerly/commit/8e5f94df95df5cb29bef518fc172ad385dccc2b9))
* **transactions:** refine filters and warnings ([90512cf](https://github.com/merendamattia/ledgerly/commit/90512cfaf2e3e9e34b3ef305d9bba1749d5f886f))


### Features

* **integrations:** add personal wallet tokens ([7a552ea](https://github.com/merendamattia/ledgerly/commit/7a552ea425050ec0039fcfc400eefff4a6c67044)), closes [#49](https://github.com/merendamattia/ledgerly/issues/49)
* **integrations:** guide Wallet setup ([12f95d5](https://github.com/merendamattia/ledgerly/commit/12f95d57a28dae79959bff20b69e839eb5566f75))
* **release:** announce latest changelog release ([d650b9d](https://github.com/merendamattia/ledgerly/commit/d650b9d8681e0cce89e7773df73f8ad53b8866d8))

## [2.1.1](https://github.com/merendamattia/ledgerly/compare/v2.1.0...v2.1.1) (2026-08-31)


### Bug Fixes

* **frontend:** contain mobile account layouts ([f8f95f0](https://github.com/merendamattia/ledgerly/commit/f8f95f0bb84fe158abbffe3c0c5dd7beedc3cd35))

# [2.1.0](https://github.com/merendamattia/ledgerly/compare/v2.0.0...v2.1.0) (2026-08-31)


### Bug Fixes

* **auth:** close admin route and FX gaps ([6d85b73](https://github.com/merendamattia/ledgerly/commit/6d85b73334020b157a89d6e63120a04748c9cf49))
* **auth:** close provisioning onboarding race ([b050089](https://github.com/merendamattia/ledgerly/commit/b0500893d75381d6351325082a91cf93419877ea))
* **auth:** isolate frontend cache by session ([c3dabbe](https://github.com/merendamattia/ledgerly/commit/c3dabbe70a96014652c6bcbbb5f71bc5f3ed9992))
* **auth:** redirect after password setup ([795c886](https://github.com/merendamattia/ledgerly/commit/795c88668d12ee8234459bdf8745e4189ba08999))
* **auth:** secure password changes and share provider prices ([ce1dfa9](https://github.com/merendamattia/ledgerly/commit/ce1dfa911949b466fbe34c07263d3c4573d2d409))
* **frontend:** align snapshot account view ([5a5822c](https://github.com/merendamattia/ledgerly/commit/5a5822c5821ff1f47adc66a5c04c282283b9ff96))
* **logo:** update application logo ([50e3644](https://github.com/merendamattia/ledgerly/commit/50e3644fcc1971696c9c53a153704ad8b04e2859))
* **prices:** preserve legacy bond anchors ([46d5531](https://github.com/merendamattia/ledgerly/commit/46d553109f9c1ba4ac1bb93bdf9b6967733befd1))


### Features

* **auth:** add admin-managed multi-user accounts ([ed61670](https://github.com/merendamattia/ledgerly/commit/ed61670db84d026bf0a6235fd7a93d4ed1ef86bd))

# [2.0.0](https://github.com/merendamattia/ledgerly/compare/v1.2.0...v2.0.0) (2026-08-28)


* feat(frontend)!: ship adaptive UI 2.0 ([f2a54dd](https://github.com/merendamattia/ledgerly/commit/f2a54dd5b9246f7aa063da86ba8f189117f9bb62))


### Bug Fixes

* **charts:** stack cash flow outflows ([3e15af9](https://github.com/merendamattia/ledgerly/commit/3e15af908b843699975f449e343faee210548053))


### Features

* **activity:** add period insights ([32fbc1f](https://github.com/merendamattia/ledgerly/commit/32fbc1f73c1b093c3557fc8c2ba2b037bae601bb))
* **frontend:** add adaptive finance UI ([f92000b](https://github.com/merendamattia/ledgerly/commit/f92000b07474945dd5fe415d6f866a45e005fc14))


### BREAKING CHANGES

* Replaces the Ledgerly navigation, account registry, period controls, overlay styling, and chart stack, and releases every workspace as 2.0.0. No API migration is required.

# [1.2.0](https://github.com/merendamattia/ledgerly/compare/v1.1.1...v1.2.0) (2026-08-27)


### Bug Fixes

* **ci:** scope commit check to pull requests ([6166fed](https://github.com/merendamattia/ledgerly/commit/6166fed05c18c7b7f8928d794a4e7b02ed80af03))
* **matrix:** use live period baselines ([b6deab3](https://github.com/merendamattia/ledgerly/commit/b6deab330e2ed73828f0e33027ee7d6dc52005cb))
* **matrix:** use UTC period boundaries ([b9c837e](https://github.com/merendamattia/ledgerly/commit/b9c837e9b5f923a423a9f401a06825a4ad14aeec))
* **transactions:** complete bounded period results ([8da530a](https://github.com/merendamattia/ledgerly/commit/8da530a34a99d3081294261d92a933086980d824))
* **transactions:** prioritize mobile period summary ([#39](https://github.com/merendamattia/ledgerly/issues/39)) ([5c9f2f0](https://github.com/merendamattia/ledgerly/commit/5c9f2f0a8c829ee5a6c62fa5a8e7350515d11275))


### Features

* **transactions:** add custom date-range filters ([e1dbc62](https://github.com/merendamattia/ledgerly/commit/e1dbc625e23ac7cda9f7ba859404c685f0bd2118))

## [1.1.1](https://github.com/merendamattia/ledgerly/compare/v1.1.0...v1.1.1) (2026-08-10)


### Bug Fixes

* **recurring:** hide ended recurring rules ([36f9b7e](https://github.com/merendamattia/ledgerly/commit/36f9b7ecbcd83076dccff7f7f63404a162489363))
* **transactions:** adjust mobile page size for better usability ([0254e68](https://github.com/merendamattia/ledgerly/commit/0254e68186ebb676c6ea26b6e48bbedb39ba8406))
* **transactions:** search across all pages ([ae8e15d](https://github.com/merendamattia/ledgerly/commit/ae8e15d06d79a51c84a80bd5171d5aeb15a44d9f))

# [1.1.0](https://github.com/merendamattia/ledgerly/compare/v1.0.1...v1.1.0) (2026-07-17)


### Bug Fixes

* **ci:** allow auto-assign to read its config ([70e623f](https://github.com/merendamattia/ledgerly/commit/70e623f6e7df1fda8484bddccdb08a8f7fd0ed71))
* **frontend:** address snapshot review feedback ([95c0a5a](https://github.com/merendamattia/ledgerly/commit/95c0a5ab90d317994517ba0466b0ac217288fa7d))


### Features

* add responsive finance charts ([9f7eca4](https://github.com/merendamattia/ledgerly/commit/9f7eca448d344c3f057cef78c3abc6e21414d212))
* **frontend:** integrate account snapshots into wealth ([5552251](https://github.com/merendamattia/ledgerly/commit/5552251341b68c86fa508525fd5803868fea283a))

## [1.0.1](https://github.com/merendamattia/ledgerly/compare/v1.0.0...v1.0.1) (2026-07-11)


### Bug Fixes

* **charts:** span y-axis bounds across all series ([e9a3391](https://github.com/merendamattia/ledgerly/commit/e9a3391131306e7b3f9c2c9c51333b2d7bdf8e92))

# 1.0.0 (2026-07-11)


### Bug Fixes

* **accounts:** stop edits resetting cash account category ([4755c69](https://github.com/merendamattia/ledgerly/commit/4755c69453105181d292488b5cec3b8cb0ed2b30))
* **backend:** copy workspace node_modules in Docker ([53a074d](https://github.com/merendamattia/ledgerly/commit/53a074dbffe3a4993c6076a4a84df3b6f7c42da3))
* **charts:** pad net worth y-axis symmetrically ([67c192e](https://github.com/merendamattia/ledgerly/commit/67c192e6d68b5567f74aa123ff4f367847b75e69))
* **charts:** tighten net worth y-axis bounds ([6c3c1f8](https://github.com/merendamattia/ledgerly/commit/6c3c1f85bd811c9e5eb18b8646e122fe44807f97))
* **ci:** satisfy TypeScript and React lint checks ([3d3f5c9](https://github.com/merendamattia/ledgerly/commit/3d3f5c988ece52a4adde0dc1ede8f9d9f919d9a7))
* **cron:** run nightly price update at 02:20 ([818703a](https://github.com/merendamattia/ledgerly/commit/818703a3853438161c51040cc20cfc4c8e958c33))
* **cron:** update persisted nightly price schedule ([99fe44a](https://github.com/merendamattia/ledgerly/commit/99fe44a573dd349d0778bc3dde7c28aeaf7b8266))
* fix privacy mode state initialization ([1ee2907](https://github.com/merendamattia/ledgerly/commit/1ee2907bc53a9ec309ec1af4a1bacb0ca9061793))
* **frontend:** align period performance display across overview and investments ([1b32183](https://github.com/merendamattia/ledgerly/commit/1b321831f7aa2289f17c56396025872d393eafdb))
* **investments:** make snapshot panel legible on mobile ([22a696e](https://github.com/merendamattia/ledgerly/commit/22a696eb8eab13bd612bffbfda3efbc2f620b50b))
* **layout:** widen bottom padding to clear fixed nav bar ([ffb5617](https://github.com/merendamattia/ledgerly/commit/ffb561776beb11434b180cbe0269ad62d3916a0c))
* separate future movements from current totals ([1796e27](https://github.com/merendamattia/ledgerly/commit/1796e27f4b8c850cafb67c15b8b9ff197657f71b))
* **ui:** keep detail popups bound to live query data ([2cda071](https://github.com/merendamattia/ledgerly/commit/2cda071e4acee1173f537c468e7465ae51aee495))
* update Button component to include nativeButton prop ([50afd39](https://github.com/merendamattia/ledgerly/commit/50afd39f5ed81c03dd39f6cd8997a2eb968644e0))


### Features

* activity list pages 10 (desktop) / 5 (mobile) with a primary Load more. ([b25437d](https://github.com/merendamattia/ledgerly/commit/b25437da5a6b8ba9ec92c129aa6ec9f9074f1f45))
* add asset matrix dashboard ([049791c](https://github.com/merendamattia/ledgerly/commit/049791c490aa9b9abee5cc035dadd821758b8956))
* add bulk snapshot deletion by category ([1ec309d](https://github.com/merendamattia/ledgerly/commit/1ec309d743f8ad89f1f295ebbb89b23cf422969d))
* add investment transaction management components and hooks ([308bf79](https://github.com/merendamattia/ledgerly/commit/308bf79d75cdf710ded95f84966ae3ffbf512931))
* **assets:** rename a tracked asset ([64e72cc](https://github.com/merendamattia/ledgerly/commit/64e72cca0454cd0f06024ab1ec9e6185a0e7f134))
* **bonds:** anchor back-dated bond history at purchase price ([ae4a876](https://github.com/merendamattia/ledgerly/commit/ae4a8768945b9095e4ab2ea46cb4b5f2f92ee172))
* **bonds:** price bonds nightly via Yahoo live quote ([22b51fa](https://github.com/merendamattia/ledgerly/commit/22b51faabf102f9c921a896d2a330ab1cea8bccb))
* **cashflow:** rebuild cash flow page with period picker and analytics ([0fb421e](https://github.com/merendamattia/ledgerly/commit/0fb421ec35c11ecf9d33e8a082a2e0c7a1f8fcc2))
* **cashflow:** split investments from spending, stack in charts ([7f7c9a3](https://github.com/merendamattia/ledgerly/commit/7f7c9a3935b1bfefb8b4af22382173ef3e81a89a))
* **categories:** add per-category emoji ([53669d6](https://github.com/merendamattia/ledgerly/commit/53669d6b46c3583c6a828a4863c8fe0da28d8eb0))
* **cron:** split nightly job into prices, fx, snapshots ([da4b0db](https://github.com/merendamattia/ledgerly/commit/da4b0db79e73f9e0f853e083f468b016379432f3))
* **expenses:** add cached hashtag endpoint ([bdb64a2](https://github.com/merendamattia/ledgerly/commit/bdb64a267a5c475005b884e788619f5014860745))
* **frontend:** add branded app icons ([1c8bd45](https://github.com/merendamattia/ledgerly/commit/1c8bd458798b6e932399d3176e4b6e400227355d))
* **frontend:** add persistent privacy mode for financial values ([d80bbe7](https://github.com/merendamattia/ledgerly/commit/d80bbe7a49bc3057941447aa064d734c0b1e0335))
* **frontend:** dynamic chart axis, trim cents, mobile bars ([cc9be01](https://github.com/merendamattia/ledgerly/commit/cc9be01f267a73bc59dd4339037e7bb7fe2bc1c9))
* **frontend:** group movements by day in a reusable list ([e5da470](https://github.com/merendamattia/ledgerly/commit/e5da470dae33d43b50ea7d7176cb22253f79828d))
* **frontend:** mobile-first responsive overhaul ([9e1e8e1](https://github.com/merendamattia/ledgerly/commit/9e1e8e10f6239456a3dbbb5e1cfe633c96870293))
* **frontend:** mobile-first responsive overhaul ([08b7d2a](https://github.com/merendamattia/ledgerly/commit/08b7d2ac0dbea0d0037baede7edc960c48e6c539))
* **frontend:** reskin UI to "Modern Ledger" design ([3ca70f8](https://github.com/merendamattia/ledgerly/commit/3ca70f82ace87cc3cef896e99999939eb05b844e))
* **investments:** add rebalancing and 4-pillars cards ([8877682](https://github.com/merendamattia/ledgerly/commit/88776822476f92138b8ad213846d8e8025a51d1c))
* **investments:** configurable CSV column mapping on import ([7ddfde9](https://github.com/merendamattia/ledgerly/commit/7ddfde93d8dc8057863794104bfccf8755266814))
* **investments:** persist notes for snapshot fields ([b5f6977](https://github.com/merendamattia/ledgerly/commit/b5f697769cdcbfa6ec80039a2c7a6dcd74c2bb0e))
* **investments:** position metrics, movement drawer, rail sidebar ([6a311ae](https://github.com/merendamattia/ledgerly/commit/6a311ae3f7c17317549f99a53dc2f5515480ba97))
* **investments:** redesign portfolio page + slide-in add ([9592c26](https://github.com/merendamattia/ledgerly/commit/9592c2609878b6af8138640d982057fd9c79ea34)), closes [#5b7d10](https://github.com/merendamattia/ledgerly/issues/5b7d10)
* **investments:** timeframe-synced charts + dashboard ([5e5f590](https://github.com/merendamattia/ledgerly/commit/5e5f590693f7f0a38e3ba4edfbafb2d83cf80571))
* **matrix:** add cash-flow matrix with view selector ([89b840c](https://github.com/merendamattia/ledgerly/commit/89b840c47792306da18fa285028f1523ef64cc73))
* optimize ledger workflows and self-host app fonts ([9279481](https://github.com/merendamattia/ledgerly/commit/9279481d5e5b9bf8a88155c485e7990f7c990f24))
* **rebalance:** row detail popup + rebalance-now plan ([68bed72](https://github.com/merendamattia/ledgerly/commit/68bed723366d6221a3e0c29a62d0a32c80b9eac9))
* remove cashAccountId references and related functionality ([fbcdeb7](https://github.com/merendamattia/ledgerly/commit/fbcdeb7bb52e7c98206be4f108083d9973fcb2e9))
* remove category color and add database browsing functionality ([911245d](https://github.com/merendamattia/ledgerly/commit/911245d8c773fb88055e27568b424b540574bd53))
* remove CoinGecko integration and update related documentation ([b350108](https://github.com/merendamattia/ledgerly/commit/b3501085893066b39fcc1300e2afb47b69efb057))
* snapshot CSV import, cash categories, bond/commodity tickers ([79c319b](https://github.com/merendamattia/ledgerly/commit/79c319b6aa722e6b7be4cfac44bfc4ebbb3324a3))
* **transactions:** recurring movements and note hashtag tags ([f009f0b](https://github.com/merendamattia/ledgerly/commit/f009f0b46b6b29db885acabca2473c6c58ecd5c5))


### Performance Improvements

* **frontend:** lazy-load heavy dialogs, cache formatters ([f10492b](https://github.com/merendamattia/ledgerly/commit/f10492b66d2bd193d41e6eeb17666986272bc610))
* **import:** scope dedupe to imported date/ticker range ([fba2d4a](https://github.com/merendamattia/ledgerly/commit/fba2d4a11c4cb83177cfa0566a202cfa92646444))
* **prices:** batch latest quotes Redis-first ([d3104ba](https://github.com/merendamattia/ledgerly/commit/d3104ba03ed60c27e02271ffb5a9afff33942021))
