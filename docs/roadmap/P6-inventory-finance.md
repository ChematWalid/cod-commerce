# P6 — Inventory & finance

**Phase goal:** stock movements driven by delivery events, locations and packaging, the wallets ledger with carrier cash collection, the profit report with costs and ad spend, the product study simulator, packs that use the stock of their products, and partly accepted parcels.

**Exit criteria (from README):** Dispatch/return move stock; collections post to wallets; P&L for a range matches a hand-computed fixture; a pack uses the stock of its products; a partly accepted parcel counts only what was accepted and paid. `/ponytail-audit` run on the phase branch and its must-fix findings fixed before the phase PR into `main` (ADR 0019).

**Rules for every session in this phase (ADR 0019, CLAUDE.md §3b):** ponytail (smallest complete change, reuse first) and napkin; UI follows root `DESIGN.md` tokens, mobile-first, RTL, real states, WCAG 2.2 AA. The user's rules also hold: one thing per unit, data over constants, no business rules in frontends (ADR 0017), and every deferred finding filed as an issue. Use the UI components the repo already has; no component library is adopted in part (an app-wide adoption is deferred until after P8).

**Session order and lanes:** P6.S1 first (needs P5.S3 merged). Then P6.S2 (locations/packaging) and P6.S3 (wallets) in parallel; then P6.S7 (packs) after P6.S1, and P6.S6 (partly accepted parcels) after P6.S7 and Task 1 of P6.S3, because both change which units an order line stands for; P6.S4 (profit) last, after P6.S3, P6.S6 and P6.S7. P6.S5 (simulator) has no dependency on the rest of P6 (needs only P1.S5) and can run any time, including before P6.S1.

**Conventions for all P6 sessions**
- Inventory and finance only SUBSCRIBE to domain events from `packages/shared/events` on the Vendure EventBus (`OrderDispatched`, `ReturnProcessed`, `OrderReturned`, `OrderDelivered`, `StockMovementRecorded`); delivery code never calls them. `StockMovementRecorded` is defined by P6.S1. A collection sends no event: P6.S4 reads finance's tables (D6347).
- Subscribers are idempotent (dedupe on event id + order id) so a replayed event never double-moves stock or money.
- Every entity carries `businessId` (+ `storeId` when store-scoped); every endpoint passes the tenant guard. Money is stored as integer minor-safe decimals in the wallet currency; DZD amounts use the precision 0 money strategy (ADR 0004: 9 100 DZD stored as 9100); DZD is the reporting currency.
- Plan gates call `requireFeature('<feature>')` from `packages/shared` (a no-op until P9.S1): tracked-items limit in inventory, full finance in finance.
- Own branding only: never use the name "Tassyir", its logo or copy.

---

## P6.S1 — Inventory core & auto movements

| Field | Value |
|---|---|
| **Goal** | Per-variant inventory with adjustments and movement history, automatically driven by dispatch and return events, with buy price frozen at sale. |
| **Branch** | `feat/p6-s1-inventory` |
| **GitHub issue** | `P6.S1 Inventory core & auto movements` (label `phase-6`, milestone `P6 Inventory & finance`) |
| **Prerequisites** | P5.S3 (and transitively P5.S1/S2, P2.S1, P4.S1) |
| **Parallel-safe** | Yes with P5.S4–S7. Owns `plugins/inventory/**`, `packages/shared/events/stock-movement-recorded.ts`. Replaces the `StockAvailability` no-op port from P5.S1 with a real provider (one registration line in the carriers config). |
| **Model / size** | Sonnet · L |
| **External needs** | None. |

**Inventory rows covered**
- Stock per variant: on shelf, at carrier, damaged, cost per unit; expand variants; filters store, stock status (low, out, at carrier)
- Add stock (product picker), adjust stock, import stock sheet (xlsx/csv, preview), export
- Auto movements: −1 on dispatch, +1 on restocked return, damaged bucket
- Movements history: type, item, direction, reason, note, price, date, link to order
- Buy-price history (cost frozen at time of sale)
- Stock warning when confirming (orders section)
- Inventory per variant with buy price and low-stock level; auto stock-out on dispatch; adjust with reasons (Received, Correction, Stock count, Damaged, Theft or loss, Promotion or gift); transfers between locations — *transfers deferred to P6.S2*

**Read first**
- docs/roadmap/plans/P6.S1-plan.md (executable plan)
- docs/roadmap/plans/P6.S1-7b-plan.md (executable plan, issue 809)
- `CLAUDE.md` (repo root; session procedure) and this session's plan in `docs/roadmap/plans/` once written.
- `docs/roadmap/CONTRIBUTING.md`; handoffs `P5.S3.md`, `P5.S1.md` (`StockAvailability` port), `P4.S1.md` (`PreConfirmCheck` registry)
- `docs/research/data-model.md`: "Inventory" (batch endpoint, Inventory, Movement, reasons, KPI tiles, Add Stock UI, "stock is only tracked once a product has inventory")
- `docs/research/dashboard-captures.md`: "Inventory"; `docs/research/second-pass.md`: "Other order actions" (Process return: back to stock / damaged / didn't arrive); `docs/research/api-surface.md`: "Inventory" and `/orders/:id/stock`

**High-level plan**
1. Entities `Inventory` (variantId, quantity, lowQuantity, reservedQuantity, price/buy price, default location) and `StockMovement` (itemId, itemType, action in/out, quantity, price, previousQuantity, previousPrice, locationId, orderId, actorId, reason, note, itemDetails); `StockMovementRecorded` event; central `recordMovement` service in a transaction → commit `feat(inventory): inventory and movement entities`
2. `POST /inventory/batch`, `/inventory/add/:id`, `/inventory/adjust/:id` (reasons list), `/inventory/summary`, untrack; low/out status → commit `feat(inventory): add and adjust stock endpoints`
3. Subscribers: `OrderDispatched` → out (`order_dispatched`) and freeze buy price on the order line; `ReturnProcessed` → in (restock), damaged bucket, missing stays at-carrier; at-carrier quantity computed; real `StockAvailability` provider for dispatch preflight (`stockShort`) → commit `feat(inventory): dispatch and return subscribers`
4. Dashboard Inventory page: KPI tiles (Sellable qty + value, At carrier, Low stock, Damaged), Products tab with expandable variants, filters, Add Stock dialog (product picker, per-variant buy price/quantity/low alert, "Apply to all variants", empty = skip, 0 = start counting), Adjust stock dialog → commit `feat(inventory): inventory dashboard and add/adjust dialogs`
5. Movements tab (history with order links) and `GET /inventory/history`; stock sheet import (preview, xlsx/csv) and export (uploaded and generated files in the private bucket in Algerian object storage, never R2, ADR 0011/0012) → commit `feat(inventory): movements history and import/export`
6. Stock warning on confirm: `GET /orders/:id/stock` + "In stock · N available" per line in order detail, and a `PreConfirmCheck` provider registered in P4.S1's registry returning `warn` (never `block`) when a line is short → commit `feat(inventory): stock warning on confirm`

**Deliverables**
- Plugin `plugins/inventory` (server + dashboard), migrations, event definition, subscribers, import/export, `requireFeature('tracked_items')` call at tracking creation.

**Acceptance criteria**
- [x] Batch add creates inventory with reason `received` ("Initial inventory creation (batch)") and a movement per variant. (changed: the movement is `received`, without the batch text (D6190, D6123))
- [x] Dispatching an order lowers on-shelf stock by line quantity and records an `out` movement with `orderId` and reason `order_dispatched`; replaying `OrderDispatched` changes nothing.
- [x] `ReturnProcessed` with restock 2 / damaged 1 / missing 1 adds 2 to shelf, 1 to damaged, leaves 1 counted at carrier; each recorded as movements with `StockMovementRecorded`.
- [x] Returns processed for products without inventory do not create stock.
- [x] Manual adjust supports ± and the six reasons; history lists type, item, direction, reason, note, price, date and links to the order.
- [x] Order line cost is frozen at dispatch (later buy-price changes do not alter past orders' cost).
- [x] Dispatching more than available reports the line in `stockShort` unless the product allows out-of-stock orders.
- [x] KPI tiles and Low stock / Out / At carrier filters match seeded data; confirm warns when stock is short.
- [x] Import preview flags bad rows; export round-trips through import.
- [x] ponytail-review clean (`/ponytail-review` run on the PR; deferred findings filed as issues; ADR 0019).
- [x] UI matches DESIGN.md (screenshots at mobile and desktop widths in `docs/evidence/<session-id>/`); a session with no UI writes "no UI" here.
- [x] napkin updated (`.claude/napkin.md` curated; new recurring gotchas added).
- [x] Observability shipped with the part (ADR 0019 §6): JSON logs with an `event` name on every failure and important state change (no PII), OTel counters/histograms for the business flow with low-cardinality labels, spans on slow or critical paths, a Prometheus alert with a promtool test and a runbook entry where a signal should page or notify (ADR 0015), Grafana panels, a unit test per new counter; signals listed in the handoff.

**Verification**
- Unit: movement math, buy-price freezing, idempotent subscribers. Integration: event→movement flow with test Postgres and a fake dispatch/return; endpoints.
- Browser: Inventory (Products, Movements), Add Stock and Adjust dialogs vs Tassyir "Inventory" capture and data-model UI notes.
- Multi-tenant: inventory, movements, import and export for business A are invisible to B; an event for A never moves B's stock.

**Out of scope**
- Locations and transfers, packaging (P6.S2); wallet postings from stock purchases (P6.S3 subscribes to `StockMovementRecorded`); the 25-tracked-items enforcement (P9.S1).

**Kickoff prompt**
```
You are running session P6.S1 "Inventory core & auto movements" of the roadmap in docs/roadmap/.
Follow CLAUDE.md at the repo root for every step. First write your plan with the writing-plans
skill, save it to docs/roadmap/plans/<this session ID>-plan.md (or follow it if it exists), commit it.
Read docs/roadmap/P6-inventory-finance.md (section P6.S1), docs/roadmap/CONTRIBUTING.md,
and the files listed under "Read first". Follow CONTRIBUTING.md exactly:
branch feat/p6-s1-inventory from an up-to-date phase/P6 (PR into phase/P6, ADR 0018), small Conventional Commits after each step,
no Claude attribution in commits or PRs (no Co-Authored-By trailer, no "Generated with" line).
Use the writing-plans skill to expand the high-level plan, then implement it step by step,
verifying each step. Finish with the end-of-session checklist in CONTRIBUTING.md
(tick inventory rows, write the handoff note, commit, push, gh pr create), report the PR
link and stop without merging.
```

**Ends with** (from CONTRIBUTING.md): tick inventory rows → write `docs/roadmap/handoff/P6.S1.md` → commit → push → `gh pr create` → report PR link → stop.

---

## P6.S2 — Locations, transfers & packaging

| Field | Value |
|---|---|
| **Goal** | Stock locations with transfers between them, and packaging inventory. |
| **Branch** | `feat/p6-s2-locations-packaging` |
| **GitHub issue** | `P6.S2 Locations, transfers & packaging` (label `phase-6`, milestone `P6 Inventory & finance`) |
| **Prerequisites** | P6.S1 |
| **Parallel-safe** | Yes with P6.S3, P6.S5. Owns `plugins/inventory/src/locations/**`, `plugins/inventory/src/packaging/**` and their dashboard tabs (Packaging tab, settings Locations tab); touches S1 files only via additive migrations. |
| **Model / size** | Sonnet · M |
| **External needs** | None. |

**Inventory rows covered**
- Packaging inventory: name, quantity, unit price, low-stock threshold, linked products; available/transit/delivered/damaged
- Stock locations: warehouse / shop / carrier hub, wilaya, address, ships from here
- Inventory per variant … transfers between locations — *transfers part*

**Read first**
- `CLAUDE.md` (repo root; session procedure) and this session's plan in `docs/roadmap/plans/` once written.
- `docs/roadmap/plans/P6.S2-plan.md` (executable plan)
- `docs/roadmap/CONTRIBUTING.md`; handoff `P6.S1.md`
- `docs/research/data-model.md`: "Inventory" (default location auto-created; movements have `locationId`, `transferId`, `itemType: package`)
- `docs/research/dashboard-captures.md`: "Inventory" (Packaging columns, `/inventory/locations?includeInactive`); `docs/research/api-surface.md`: "Inventory" (`/inventory/locations/:id/default`, `/consolidate`, `/transfers`, `/packages/adjust/:id`)

**High-level plan**
1. `StockLocation` entity (type warehouse/shop/carrier hub, wilaya, address, shipsFromHere, isDefault, isActive), default created per store, per-location quantities on inventory → commit `feat(inventory): stock locations`
2. Locations settings tab: CRUD, set default, deactivate, consolidate (move all stock into one) → commit `feat(inventory): locations settings and consolidate`
3. Transfers: `POST /inventory/transfers` creating paired out/in movements sharing `transferId`, with validation of available quantity; transfer dialog → commit `feat(inventory): transfers between locations`
4. Packaging entity (name, quantity, unit price, low threshold, linked products) with counters available/transit/delivered/damaged, `POST /inventory/packages/adjust/:id`, movements with `itemType: package` → commit `feat(inventory): packaging inventory`
5. Packaging tab UI (columns Packaging, Available Stock, Transit, Delivered, Damaged, Unit Price, Actions; Add Packaging); auto consume/transit/deliver counters via existing dispatch/delivered/return events for linked products → commit `feat(inventory): packaging tab and event-driven counters`

**Deliverables**
- Locations and packaging modules inside `plugins/inventory`, migrations, two dashboard tabs, transfer dialog, endpoints named above.

**Acceptance criteria**
- [x] A default location exists per store; only one default at a time; "ships from here" locations feed dispatch stock availability.
- [x] A transfer moves N units A→B atomically: two movements share a `transferId`, totals unchanged, cannot exceed available.
- [x] Consolidate moves all stock to one location and leaves the others empty and deactivatable.
- [x] Packaging low-stock alert fires below threshold; a linked product's dispatch moves packaging available→transit, delivery→delivered, damaged return→damaged (event-driven, idempotent). (changed: the alert is a mark on the screen and a log, the notification is P7; one box per parcel (D6219, D6213))
- [x] Packaging adjust writes movements with `itemType: package`.
- [x] ponytail-review clean (`/ponytail-review` run on the PR; deferred findings filed as issues; ADR 0019).
- [x] UI matches DESIGN.md (screenshots at mobile and desktop widths in `docs/evidence/<session-id>/`); a session with no UI writes "no UI" here.
- [x] napkin updated (`.claude/napkin.md` curated; new recurring gotchas added).
- [x] Observability shipped with the part (ADR 0019 §6): JSON logs with an `event` name on every failure and important state change (no PII), OTel counters/histograms for the business flow with low-cardinality labels, spans on slow or critical paths, a Prometheus alert with a promtool test and a runbook entry where a signal should page or notify (ADR 0015), Grafana panels, a unit test per new counter; signals listed in the handoff.

**Verification**
- Unit: transfer validation, packaging counter transitions. Integration: events → packaging counters; transfers with test Postgres.
- Browser: Packaging tab and Locations settings vs Tassyir "Inventory" (Packaging) capture.
- Multi-tenant: locations, transfers and packaging are per business/store; cross-tenant transfer attempts are rejected.

**Out of scope**
- Core stock and movements (P6.S1); carrier hub reconciliation with real carriers.

**Kickoff prompt**
```
You are running session P6.S2 "Locations, transfers & packaging" of the roadmap in docs/roadmap/.
Follow CLAUDE.md at the repo root for every step. First write your plan with the writing-plans
skill, save it to docs/roadmap/plans/<this session ID>-plan.md (or follow it if it exists), commit it.
Read docs/roadmap/P6-inventory-finance.md (section P6.S2), docs/roadmap/CONTRIBUTING.md,
and the files listed under "Read first". Follow CONTRIBUTING.md exactly:
branch feat/p6-s2-locations-packaging from an up-to-date phase/P6 (PR into phase/P6, ADR 0018), small Conventional Commits after each step,
no Claude attribution in commits or PRs (no Co-Authored-By trailer, no "Generated with" line).
Use the writing-plans skill to expand the high-level plan, then implement it step by step,
verifying each step. Finish with the end-of-session checklist in CONTRIBUTING.md
(tick inventory rows, write the handoff note, commit, push, gh pr create), report the PR
link and stop without merging.
```

**Ends with** (from CONTRIBUTING.md): tick inventory rows → write `docs/roadmap/handoff/P6.S2.md` → commit → push → `gh pr create` → report PR link → stop.

---

## P6.S3 — Wallets ledger & carrier collections

| Field | Value |
|---|---|
| **Goal** | Multi-currency wallets with an automatic ledger, carrier cash held and collection recording, payouts, forecast and "money right now". |
| **Branch** | `feat/p6-s3-wallets` |
| **GitHub issue** | `P6.S3 Wallets ledger & carrier collections` (label `phase-6`, milestone `P6 Inventory & finance`) |
| **Prerequisites** | P6.S1 |
| **Parallel-safe** | Yes with P6.S2, P6.S5. Owns `plugins/finance/**` (wallets, collections, outlook). |
| **Model / size** | Opus · L |
| **External needs** | None. |

**Inventory rows covered**
- Wallets: create (DZD/USD/EUR), add cash, spend, move money, correct balance, rename, archive; ledger with filters; capital add/reduce
- Money in / money out, your money right now, cash outlook
- Carrier cash: held per carrier, payouts, record a collection into a wallet, opening balance
- Automatic wallet ledger: stock purchases, return fees, carrier payouts; overdrawn warning; "What's coming" cash forecast
- Carrier collection with expected vs received and difference category
- P&L "at most" … working money (carriers + road + stock) — *working-money part only; P&L in P6.S4*
- Plan gate: full finance on Advanced only — *call `requireFeature('finance')`; enforced in P9.S1*

**Read first**
- docs/roadmap/plans/P6.S3-plan.md (executable plan)
- docs/roadmap/plans/P6.S3-893-plan.md (executable plan of issue 893, its last PR)
- `CLAUDE.md` (repo root; session procedure) and this session's plan in `docs/roadmap/plans/` once written.
- `docs/roadmap/CONTRIBUTING.md`; handoffs `P6.S1.md`, `P5.S2.md`, `P5.S3.md`
- `docs/research/second-pass.md`: "Cash collection and finance (performed)" (Record a collection, Automatic wallet ledger, What's coming, "Your money right now")
- `docs/research/dashboard-captures.md`: "Finance" (Wallets, Home money-on-the-way notes); `docs/research/api-surface.md`: "Finance" (`/finance/wallets`, `/transactions`, `/movements`, `/capital`, `/cashout/delivery*`, `/payouts/refresh`, `/money-map`, `/outlook`)

**High-level plan**
1. Entities `Wallet` (name, currency DZD/USD/EUR, archived; default "Cash" auto-created) and append-only `WalletTransaction` ledger (type, subject, pot, actor, amount, refs); balance derived from ledger; `requireFeature` hook → commit `feat(finance): wallets and ledger`
2. Wallet operations: add cash, spend, move money (same-currency, paired entries), correct balance ("Record what you actually have"), rename, archive, capital add/reduce; ledger filters (pots, types, In/Out) and totals Money in / out / Net → commit `feat(finance): wallet operations and ledger filters`
3. Event subscribers: `StockMovementRecorded` with reason `received` and a price → "Stock purchase" (one per variant); `parcel.status_changed` to `returned` → "Return fee" on the carrier's balance, not in a wallet (default DZD 200 per returned parcel, configurable per business; user's ruling, 2026-12-28; never from `OrderReturned`, which a lost parcel's order also sends, P6.S1 D6126); "Carrier payout" (+) in the collection's own transaction → commit `feat(finance): automatic ledger entries from events`
4. Carrier cash held per carrier (cash really collected on delivered orders, less open return fees for the balance), `POST /finance/cashout/delivery {deliveryAgentId, walletId, note, amount?}` creating `Collection` (expected vs received, `difference`, `differenceCategory`, `orderCount`, `isOpeningBalance`); payouts list (the refresh hook is an issue, `after-roadmap`: no carrier reports payouts) → commit `feat(finance): carrier cash held and collections`
5. Dashboard: Finance → Wallets tab (pots, New wallet, Add cash, Spend, ledger), Record collection dialog (held per carrier, amount defaults to all held, More options: into wallet / not into a wallet, note, "Record DZD N"), overdrawn warning → commit `feat(finance): wallets and collection screens`
6. "What's coming" forecast (7/30/90 days: due expenses vs cash; nudge when none) and "Your money right now" (at carriers, on the road, in stock at buy price = working money, last collection) → commit `feat(finance): outlook and money-right-now`

**Deliverables**
- Plugin `plugins/finance` (wallets, collections, outlook modules; P6.S4 adds profit/costs to the same plugin in separate folders), endpoints named above, migrations, dashboard tabs.

**Acceptance criteria**
- [x] First access creates a default "Cash" DZD wallet; balances equal the sum of ledger entries; entries are append-only (corrections are new entries).
- [x] Adding stock at a buy price posts one "Stock purchase" per variant to the default wallet; replayed events do not duplicate.
- [x] A returned parcel charges a Return fee (default 200 DZD, editable in settings; per carrier account when set) to that carrier's balance once per parcel, and to no wallet: 7 000 held less a 200 fee = 6 800 expected. Profit counts it on the day of the return (user's ruling, 2026-12-28; it replaces the wallet entry).
- [x] Held cash per carrier equals the cash really collected on delivered, not yet collected orders; Record collection defaults to all held less the return fees still open on the carrier's balance (user's ruling, 2026-12-28); recording creates a `Collection` with `expectedAmount`, `difference` and `differenceCategory`, and a "Carrier payout" ledger entry; "Not into a wallet" records without ledger entry. Toast "Collection from <carrier> recorded".
- [x] Opening-balance collection is supported once per carrier and flagged `isOpeningBalance`.
- [x] Move money between wallets of different currencies is rejected; spend that overdraws shows the warning "usually because your starting cash was never recorded → Record what you actually have".
- [x] Forecast for 7/30/90 days sums due expenses against cash; empty state shows the nudge to add rent/salaries.
- [x] Working money = at carriers + on the road + stock at buy price, verified on a seeded fixture.
- [x] ponytail-review clean (`/ponytail-review` run on the PR; deferred findings filed as issues; ADR 0019). (no review of its own is on record; covered by the phase-wide `/ponytail-audit` of 2027-01-02)
- [x] UI matches DESIGN.md (screenshots at mobile and desktop widths in `docs/evidence/<session-id>/`); a session with no UI writes "no UI" here.
- [x] napkin updated (`.claude/napkin.md` curated; new recurring gotchas added).
- [x] Observability shipped with the part (ADR 0019 §6): JSON logs with an `event` name on every failure and important state change (no PII), OTel counters/histograms for the business flow with low-cardinality labels, spans on slow or critical paths, a Prometheus alert with a promtool test and a runbook entry where a signal should page or notify (ADR 0015), Grafana panels, a unit test per new counter; signals listed in the handoff.

**Verification**
- Unit: ledger invariants, balance derivation, collection difference categories, forecast windows. Integration: event→ledger flow (stock add, return, collection) on test Postgres.
- Browser: Finance → Wallets, Record collection dialog, What's coming vs Tassyir second-pass "Cash collection and finance" and "Finance" capture.
- Multi-tenant: wallets, ledger, collections and held amounts are per business; recording a collection against another business's carrier or wallet is rejected.

**Out of scope**
- Expenses, ad spend and P&L (P6.S4); real payout APIs from carriers beyond the refresh hook (adapters can add later); home dashboard "Money on the way" widget (P7.S2).

**Kickoff prompt**
```
You are running session P6.S3 "Wallets ledger & carrier collections" of the roadmap in docs/roadmap/.
Follow CLAUDE.md at the repo root for every step. First write your plan with the writing-plans
skill, save it to docs/roadmap/plans/<this session ID>-plan.md (or follow it if it exists), commit it.
Read docs/roadmap/P6-inventory-finance.md (section P6.S3), docs/roadmap/CONTRIBUTING.md,
and the files listed under "Read first". Follow CONTRIBUTING.md exactly:
branch feat/p6-s3-wallets from an up-to-date phase/P6 (PR into phase/P6, ADR 0018), small Conventional Commits after each step,
no Claude attribution in commits or PRs (no Co-Authored-By trailer, no "Generated with" line).
Use the writing-plans skill to expand the high-level plan, then implement it step by step,
verifying each step. Finish with the end-of-session checklist in CONTRIBUTING.md
(tick inventory rows, write the handoff note, commit, push, gh pr create), report the PR
link and stop without merging.
```

**Ends with** (from CONTRIBUTING.md): tick inventory rows → write `docs/roadmap/handoff/P6.S3.md` → commit → push → `gh pr create` → report PR link → stop.

---

## P6.S4 — Profit report, costs & ad spend

| Field | Value |
|---|---|
| **Goal** | The profit-and-loss report for any date range, with expenses, ad spend, exchange rates and per-product/wilaya/ad profit. |
| **Branch** | `feat/p6-s4-profit-costs` |
| **GitHub issue** | `P6.S4 Profit report, costs & ad spend` (label `phase-6`, milestone `P6 Inventory & finance`) |
| **Prerequisites** | P6.S3, P6.S6, P6.S7 (and P1.S4 for salaries) |
| **Parallel-safe** | Yes with P6.S2, P6.S5. Owns `plugins/profit/**` (report, per-product) and `plugins/finance/src/costs/**` (expenses, ad spend, exchange rates). |
| **Model / size** | Opus · L |
| **External needs** | None. Ad data comes from manual records now; campaign linking and synced spend arrive in P9.S4. |

**Inventory rows covered**
- Profit report for a date range: collected revenue − product cost − delivery (net) − returns = gross profit − ad spend − expenses = net; profit and ad cost per delivered order; delivery and confirmation rates
- "Missing from this profit" checklist (no buy price, ad account disconnected, no costs)
- Money in / money out (chart) — *chart only; balances in P6.S3*
- Expenses: one-time / recurring / per order, categories (packaging, confirmation calls, shoot, influencer, rent, salaries, calls, other), scope (product / store / business), paid from wallet, next due, process due
- Ad spend records: platform, currency (DZD/USD/EUR), amount, date, product, wallet
- Exchange rates (what 1 USD costs you, history)
- Per-product profit (losing money filter, spread shared costs)
- Per-product by wilaya and per-product by ad (break-even cost per order) — *ads data filled later by P9.S4*
- Member actions (limit, stop receiving, pay salary) — *salary payment recorded as an expense*
- P&L "at most" with missing-cost warnings

**Read first**
- `CLAUDE.md` (repo root; session procedure) and this session's plan in `docs/roadmap/plans/` once written.
- docs/roadmap/plans/P6.S4-plan.md (executable plan)
- `docs/roadmap/CONTRIBUTING.md`; handoffs `P6.S3.md`, `P6.S1.md`, `P1.S4.md`
- `docs/research/second-pass.md`: "Cash collection and finance (performed)" — **Profit report worked example** (all numbers below come from it)
- `docs/research/dashboard-captures.md`: "Finance" (Report, Costs, Products, Wilayas, Ads); `docs/research/api-surface.md`: "Finance" (`/finance/pnl`, `/products`, `/products/:id/wilayas`, `/products/:id/ads`, `/ads-spend`, `/exchange-rates`, `/health`) and `/expenses`, `/expenses/process-due`

**High-level plan**
1. Entities: `Expense` (type one-time/recurring/per-order, category, scope product/store/business, amount, wallet, next due, status), `AdSpend` (platform, currency, amount, date, productId, walletId), `ExchangeRate` history; CRUD endpoints → commit `feat(finance): expenses, ad spend and exchange rates`
2. Expense processing: recurring schedule, `POST /expenses/process-due` plus BullMQ daily job posting wallet transactions (paid from wallet); salary payments from team (P1.S4) recorded as `salaries` expenses → commit `feat(finance): recurring expenses and salary payments`
3. P&L service: collected revenue (delivered orders' collected totals) − product cost at sale (frozen cost from P6.S1) + delivery net − returns (return fees) = gross − ad spend (converted at the rate in force on the date) − expenses = net "at most"; KPIs profit per delivered, ad cost per delivered, delivery rate, confirmation rate; `/finance/pnl` and `/finance/health` (missing-cost checklist) → commit `feat(profit): pnl report and missing-cost health`
4. Worked-example fixture test reproducing the second-pass numbers (below) and edge cases (missing buy price → "Incomplete", multi-currency ad spend) → commit `test(profit): worked-example fixture`
5. Per-product profit (All / Losing money; spread shared costs toggle), per-product by wilaya, per-product by ad with break-even cost per order → commit `feat(profit): per-product, wilaya and ad profit`
6. Dashboard Finance tabs Report (waterfall, KPI tiles, Missing-from-profit actions, Money in/out chart, date presets Today / Last 7 days / This month / Last month / Custom), Costs, Products, Wilayas, Ads → commit `feat(profit): finance report, costs and product tabs`

**Deliverables**
- Plugins `plugins/profit` and costs module in `plugins/finance`, endpoints above, BullMQ job, migrations, dashboard tabs.

**Acceptance criteria**
- [x] Fixture: collected revenue 8,820; product cost 4,000 (45%); delivery net +800 (9%); returns 200 (2%) → gross profit 5,420 (61%); ad spend 0; expenses 0 → net "at most" +5,420 with the warning "your real profit is lower: 1 cost is missing"; delivery rate 50%, confirmation rate 75%.
- [x] A variant without buy price flags the order cost as missing: profit-per-delivered shows "Incomplete" and the checklist links to add buy prices.
- [x] Ad spend in USD/EUR converts using the rate valid on the spend date; changing the rate later does not rewrite past reports (history respected).
- [x] Recurring expense creates entries on each due date exactly once (idempotent process-due), debits the chosen wallet, and updates next due; per-order expenses attach to delivered orders.
- [x] Expense scope product/store/business is respected in per-product and store-filtered views; "Spread shared costs" distributes business-scoped costs across products.
- [x] Losing-money filter lists products with negative profit; wilaya view sorts by most profit / lowest delivery rate; ad view shows break-even cost per order.
- [x] Paying a team member's salary creates a salaries expense and wallet debit.
- [x] `requireFeature('finance')` guards the module (no-op until P9.S1).
- [x] ponytail-review clean (`/ponytail-review` run on the PR; deferred findings filed as issues; ADR 0019).
- [x] UI matches DESIGN.md (screenshots at mobile and desktop widths in `docs/evidence/<session-id>/`); a session with no UI writes "no UI" here.
- [x] napkin updated (`.claude/napkin.md` curated; new recurring gotchas added).
- [x] Observability shipped with the part (ADR 0019 §6): JSON logs with an `event` name on every failure and important state change (no PII), OTel counters/histograms for the business flow with low-cardinality labels, spans on slow or critical paths, a Prometheus alert with a promtool test and a runbook entry where a signal should page or notify (ADR 0015), Grafana panels, a unit test per new counter; signals listed in the handoff.

**Verification**
- Unit: P&L arithmetic and rounding, currency conversion by date, spread logic, due-date generation. Integration: the worked-example fixture through the real endpoint on test Postgres.
- Browser: Finance Report/Costs/Products/Wilayas/Ads vs Tassyir "Finance" capture and second-pass profit example; screenshot the waterfall.
- Multi-tenant: P&L, expenses, ad spend, rates and per-product views for business A never include B's data; date ranges and store filters respect the tenant guard.

**Out of scope**
- Linking Meta/TikTok campaigns to products and synced spend (P9.S4); wallet ledger and collections (P6.S3); home dashboard KPIs (P7.S2); calculating and paying commissions (P7.S1; this session leaves their expense category ready).

**Kickoff prompt**
```
You are running session P6.S4 "Profit report, costs & ad spend" of the roadmap in docs/roadmap/.
Follow CLAUDE.md at the repo root for every step. First write your plan with the writing-plans
skill, save it to docs/roadmap/plans/<this session ID>-plan.md (or follow it if it exists), commit it.
Read docs/roadmap/P6-inventory-finance.md (section P6.S4), docs/roadmap/CONTRIBUTING.md,
and the files listed under "Read first". Follow CONTRIBUTING.md exactly:
branch feat/p6-s4-profit-costs from an up-to-date phase/P6 (PR into phase/P6, ADR 0018), small Conventional Commits after each step,
no Claude attribution in commits or PRs (no Co-Authored-By trailer, no "Generated with" line).
Use the writing-plans skill to expand the high-level plan, then implement it step by step,
verifying each step. Finish with the end-of-session checklist in CONTRIBUTING.md
(tick inventory rows, write the handoff note, commit, push, gh pr create), report the PR
link and stop without merging.
```

**Ends with** (from CONTRIBUTING.md): tick inventory rows → write `docs/roadmap/handoff/P6.S4.md` → commit → push → `gh pr create` → report PR link → stop.

---

## P6.S5 — Product study simulator

| Field | Value |
|---|---|
| **Goal** | A profit simulator where a merchant models a product's economics and saves studies. |
| **Branch** | `feat/p6-s5-simulator` |
| **GitHub issue** | `P6.S5 Product study simulator` (label `phase-6`, milestone `P6 Inventory & finance`) |
| **Prerequisites** | P1.S5 |
| **Parallel-safe** | Yes with any session. Owns `plugins/simulator/**` only. |
| **Model / size** | Sonnet · S |
| **External needs** | None. |

**Inventory rows covered**
- Product study simulator: buy/sale price, ad budget, ad cost per order, USD rate, confirmation and delivery rates, packaging, COD fee, return fee, delivery fee difference, fixed costs

**Read first**
- `docs/roadmap/plans/P6.S5-plan.md` (executable plan)
- `CLAUDE.md` (repo root; session procedure) and this session's plan in `docs/roadmap/plans/` once written.
- `docs/roadmap/CONTRIBUTING.md`; handoff `P1.S5.md`
- `docs/research/dashboard-captures.md`: "Finance" (Product study `/finance/simulator`); `docs/research/api-surface.md`: "Finance" (`/simulations`, `/simulations/:id`); `docs/feature-inventory.md` section 10 row text
- `docs/research/second-pass.md`: "Cash collection and finance" for how cost, delivery net and returns are defined

**High-level plan**
1. Pure calculation module in `packages/shared` (or the plugin) taking the study inputs and returning cost per order, profit per delivered order, profit per order placed, break-even ad cost, total profit for the ad budget → commit `feat(simulator): study calculation model`
2. `Simulation` entity (name, inputs, outputs snapshot, store/business scope), `/simulations` CRUD → commit `feat(simulator): saved studies api`
3. Dashboard Finance → Product study tab: form (buy price, sale price, ad budget/day, ad cost per order, USD rate, confirmation rate, delivery rate, packaging, COD fee, return fee, delivery fee difference, fixed costs/staff), live results panel, "New study", saved list with open/duplicate/delete → commit `feat(simulator): product study screen`
4. Formula README with the three worked scenarios, EN/AR strings, isolation test and screenshots → commit `test(simulator): scenarios, i18n and isolation`

**Deliverables**
- Plugin `plugins/simulator` (server + dashboard), calculation unit tests, migration.

**Acceptance criteria**
- [x] Changing any input updates cost per order and profit outputs live; USD-denominated inputs convert at the entered rate.
- [x] Formulas are documented in the plugin README with worked examples; at least three hand-computed scenarios pass in unit tests (profitable, losing, zero delivery rate guarded without NaN/Infinity).
- [x] A study can be saved, listed, reopened with identical outputs, duplicated and deleted.
- [x] Return fee and COD fee default to the business's configured values when finance settings exist, otherwise to constants. (changed: the COD fee has no business setting and is the constant 0 (D6505))
- [x] Inputs are validated (rates 0–100%, non-negative money) with zod schemas shared with the server. (changed: the delivery fee difference may be negative (D6503))
- [x] ponytail-review clean (`/ponytail-review` run on the PR; deferred findings filed as issues; ADR 0019). (no review of its own is on record; covered by the phase-wide `/ponytail-audit` of 2027-01-02)
- [x] UI matches DESIGN.md (screenshots at mobile and desktop widths in `docs/evidence/<session-id>/`); a session with no UI writes "no UI" here.
- [x] napkin updated (`.claude/napkin.md` curated; new recurring gotchas added).
- [x] Observability shipped with the part (ADR 0019 §6): JSON logs with an `event` name on every failure and important state change (no PII), OTel counters/histograms for the business flow with low-cardinality labels, spans on slow or critical paths, a Prometheus alert with a promtool test and a runbook entry where a signal should page or notify (ADR 0015), Grafana panels, a unit test per new counter; signals listed in the handoff.

**Verification**
- Unit: calculation scenarios and edge cases. Integration: `/simulations` endpoints.
- Browser: Product study screen vs Tassyir "Finance → Product study" capture (New study flow).
- Multi-tenant: studies are per business; reading or editing another business's study returns 404.

**Out of scope**
- Pulling live data from real orders (P6.S4); plan gating (P9.S1).

**Kickoff prompt**
```
You are running session P6.S5 "Product study simulator" of the roadmap in docs/roadmap/.
Follow CLAUDE.md at the repo root for every step. First write your plan with the writing-plans
skill, save it to docs/roadmap/plans/<this session ID>-plan.md (or follow it if it exists), commit it.
Read docs/roadmap/P6-inventory-finance.md (section P6.S5), docs/roadmap/CONTRIBUTING.md,
and the files listed under "Read first". Follow CONTRIBUTING.md exactly:
branch feat/p6-s5-simulator from an up-to-date phase/P6 (PR into phase/P6, ADR 0018), small Conventional Commits after each step,
no Claude attribution in commits or PRs (no Co-Authored-By trailer, no "Generated with" line).
Use the writing-plans skill to expand the high-level plan, then implement it step by step,
verifying each step. Finish with the end-of-session checklist in CONTRIBUTING.md
(tick inventory rows, write the handoff note, commit, push, gh pr create), report the PR
link and stop without merging.
```

**Ends with** (from CONTRIBUTING.md): tick inventory rows → write `docs/roadmap/handoff/P6.S5.md` → commit → push → `gh pr create` → report PR link → stop.

---

## P6.S6 — Partly accepted parcels

Added on 2026-12-28 by the owner's ruling on [issue 651](https://github.com/ChematWalid/cod-commerce/issues/651).

| Field | Value |
|---|---|
| **Goal** | Staff record that a buyer kept only some items of a parcel, with the cash really collected, and stock, cash and sales follow what was accepted. |
| **Branch** | `feat/p6-s6-partly-accepted` |
| **GitHub issue** | [651](https://github.com/ChematWalid/cod-commerce/issues/651) (label `phase-6`, milestone `P6 Inventory & finance`) |
| **Prerequisites** | P6.S1, Task 1 of P6.S3 (the cash function and its three columns), P6.S7 (which units an order line holds) |
| **Parallel-safe** | Yes with P6.S2, P6.S5. Changes order-intake, returns and tracking: not beside a session that changes the lines of an order. |
| **Model / size** | Opus · L |
| **External needs** | None. No carrier is confirmed to report it, so staff record it by hand. |

**Inventory rows covered**
- none (owner's ruling; extends "Returns: To process / Processed / All" and "Auto movements")

**Read first**
- `CLAUDE.md` and this session's plan in `docs/roadmap/plans/` once written.
- docs/roadmap/plans/P6.S6-plan.md (executable plan)
- `docs/roadmap/CONTRIBUTING.md`; handoffs `P6.S1.md`, `P6.S3.md`, `P6.S7.md`, `P5.S3.md`
- Issue 651 with its comments (the owner's rulings, the exchange rule included)
- Section "Contract for P6.S6: the cash function" in `docs/roadmap/plans/P6.S3-plan.md`

**High-level plan**
1. The acceptance action: accepted units per line and the cash collected, delivery fee included, written in one transaction under the order's lock, with one event → commit `feat(order-intake): record a partly accepted order`
2. The refused items' own return kind, processed like any return, opening no refund → commit `feat(returns): take back refused items`
3. An exchange that is itself partly accepted: what is collected and what is owed count accepted items only → commit `feat(returns): settle a partly accepted exchange`
4. Screens: choose accepted items and type the cash; "Goods are coming back" and "Exchange order" first ask whether everything was paid for → commit `feat(tracking): partly accepted dialog`

**Deliverables**
- The endpoint, its event, the return kind, migrations and dashboard dialogs.

**Acceptance criteria**
- [x] Two of three products accepted: carrier cash and "spent" show the cash typed, and the refused product comes back through a return.
- [x] The refused return opens no refund; a later return of accepted items refunds only what was paid for them.
- [x] Exchange with credit 3 000, goods kept 2 000, delivery 500: nothing to collect, 500 owed back.
- [x] Some products of a pack can be refused, each with its share of the pack's price (P6.S7).
- [x] Refused while the order is in a standing carrier collection; the message says what to do first.
- [x] ponytail-review clean (`/ponytail-review` run on the PR; deferred findings filed as issues; ADR 0019).
- [x] UI matches DESIGN.md (screenshots at mobile and desktop widths in `docs/evidence/<session-id>/`).
- [x] napkin updated (`.claude/napkin.md` curated; new recurring gotchas added).
- [x] Observability shipped with the part (ADR 0019 §6), signals listed in the handoff.

**Verification**
- Unit: the cash and share functions. Integration: the endpoint, a replayed request, two requests at once.
- Browser: the dialog on desktop and phone, Arabic and English.
- Multi-tenant: an order of business A cannot be changed or read by B.

**Out of scope**
- Reading partial statuses from carriers; profit figures (P6.S4).

**Kickoff prompt**
```
You are running session P6.S6 "Partly accepted parcels" of the roadmap in docs/roadmap/.
Follow CLAUDE.md at the repo root for every step. Load the napkin and ponytail:ponytail skills
(UI work: also awesome-design-md and read DESIGN.md), per CLAUDE.md §3b and ADR 0019. First write
your plan with the writing-plans skill, save it to docs/roadmap/plans/P6.S6-plan.md (or follow it
if it exists), commit it.
Read docs/roadmap/P6-inventory-finance.md (section P6.S6), docs/roadmap/CONTRIBUTING.md,
and the files listed under "Read first". Follow CONTRIBUTING.md exactly:
branch feat/p6-s6-partly-accepted from an up-to-date phase/P6 (PR into phase/P6, ADR 0018),
small Conventional Commits after each step, no Claude attribution in commits or PRs.
Implement the plan step by step, verifying each step. Finish with the end-of-session checklist
in CLAUDE.md section 6.
```

**Ends with** (from CONTRIBUTING.md): tick inventory rows → write `docs/roadmap/handoff/P6.S6.md` → commit → push → `gh pr create` → squash-merge into `phase/P6` → report PR link.

---

## P6.S7 — Packs use the stock of their products

Added on 2026-12-28 by the owner's ruling on [issue 772](https://github.com/ChematWalid/cod-commerce/issues/772).

| Field | Value |
|---|---|
| **Goal** | Selling a pack uses the stock of the products inside it, and the order records which ones, with the size or colour picked. |
| **Branch** | `feat/p6-s7-packs-stock` |
| **GitHub issue** | [772](https://github.com/ChematWalid/cod-commerce/issues/772) (label `phase-6`, milestone `P6 Inventory & finance`) |
| **Prerequisites** | P6.S1 |
| **Parallel-safe** | Yes with P6.S2, P6.S3, P6.S5. Changes how an order line is placed, edited and counted (order-intake, order-ops, returns, storefront form): not beside P6.S6. |
| **Model / size** | Opus · L |
| **External needs** | None. |

**Inventory rows covered**
- none (owner's ruling; completes "Product types: physical product and Pack (bundle)" and "Auto movements" for packs)

**Read first**
- `CLAUDE.md` and this session's plan in `docs/roadmap/plans/` once written.
- docs/roadmap/plans/P6.S7-plan.md (executable plan)
- `docs/roadmap/CONTRIBUTING.md`; handoffs `P2.S2.md`, `P6.S1.md`, `P5.S3.md`
- Issue 772; ADR 0004 (the quote token commits to a total); decisions D2200 to D2287 and D3434

**High-level plan**
1. The order records the products of each pack line, with variant, quantity and share of the price, frozen at placement → commit `feat(order-intake): record the products of a pack line`
2. The buyer and staff pick a size or colour where the pack leaves it open; the server refuses a pack without it → commit `feat(storefront): choose the products of a pack`
3. Holds, the last-unit lock, warnings, dispatch, undispatch, cancel and returns move the stock of the products → commit `feat(inventory): packs use the stock of their products`
4. A pack is sold out when its products are; it has no stock of its own → commit `feat(catalog): sold-out packs follow their products`
5. Order page, labels and carrier contents show what to pack → commit `feat(order-ops): show the products of a pack`

**Deliverables**
- The frozen record of a pack's products on the order, the choice in the storefront and staff forms, stock by product, migrations.

**Acceptance criteria**
- [x] Two buyers, one buying the last shirt alone and one in a pack, get exactly one order.
- [x] A returned pack puts its products back; a part of a pack can come back alone.
- [x] A later change or removal of a pack changes no placed order.
- [x] A pack that needs a choice is refused without it, by the server, in every way an order is made.
- [x] Prices and totals are the same as before for the same basket.
- [x] The frozen cost of a pack is the sum of its products' buy prices at dispatch.
- [x] ponytail-review clean (`/ponytail-review` run on the PR; deferred findings filed as issues; ADR 0019).
- [x] UI matches DESIGN.md (screenshots at mobile and desktop widths in `docs/evidence/<session-id>/`).
- [x] napkin updated (`.claude/napkin.md` curated; new recurring gotchas added).
- [x] Observability shipped with the part (ADR 0019 §6), signals listed in the handoff.

**Verification**
- Unit: the split of a pack line. Integration: every way an order is made or changed; a last-unit race; returns of part of a pack.
- Browser: product page, new order, edit and order page, on desktop and phone, Arabic and English.
- Multi-tenant: business A cannot order, read or move the stock of B's pack or its products.

**Out of scope**
- Partly accepted parcels (P6.S6); profit figures (P6.S4).

**Kickoff prompt**
```
You are running session P6.S7 "Packs use the stock of their products" of the roadmap in docs/roadmap/.
Follow CLAUDE.md at the repo root for every step. Load the napkin and ponytail:ponytail skills
(UI work: also awesome-design-md and read DESIGN.md), per CLAUDE.md §3b and ADR 0019. First write
your plan with the writing-plans skill, save it to docs/roadmap/plans/P6.S7-plan.md (or follow it
if it exists), commit it.
Read docs/roadmap/P6-inventory-finance.md (section P6.S7), docs/roadmap/CONTRIBUTING.md,
and the files listed under "Read first". Follow CONTRIBUTING.md exactly:
branch feat/p6-s7-packs-stock from an up-to-date phase/P6 (PR into phase/P6, ADR 0018),
small Conventional Commits after each step, no Claude attribution in commits or PRs.
Implement the plan step by step, verifying each step. Finish with the end-of-session checklist
in CLAUDE.md section 6.
```

**Ends with** (from CONTRIBUTING.md): tick inventory rows → write `docs/roadmap/handoff/P6.S7.md` → commit → push → `gh pr create` → squash-merge into `phase/P6` → report PR link.
