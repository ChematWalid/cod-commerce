# Evidence for P5.S1 (carriers, Private Courier and dispatch)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P5.S1.sh` (with
`P5.S1-api.sh`, `P5.S1-screens.mjs` and the shared `scripts/evidence/lib/p3-s4-*`); nothing here is hand-written except
the "What was seen" notes. Data is synthetic: the demo seed's businesses and stores, made-up buyers and courier account
names. **No carrier was called**: the only adapter of this session is the Private Courier, which has no network and no
secret field, so no credential exists to mask. The masking of secret fields is proven by
`plugins/carriers/tests/integration/account-credentials.int.test.ts` with a fake adapter.

- Image `cod-platform:local` (tagged `cod-platform:evidence-582e5029`), last image-relevant commit `582e5029c66e7cfeaf64295fc17a16c0e095eac5`.
- Compose project `cod-evidence`: api, worker, storefront.

Metrics, spans and every dashboard panel's query are in [`otel/README.md`](otel/README.md), recorded by
`scripts/evidence/P5.S1-otel.sh`.

## API transcripts

Ids and channel tokens are placeholders; every assertion ran on the real values.

| File | Endpoint |
| --- | --- |
| [`api/carriers-catalogue.md`](api/carriers-catalogue.md) | GET /delivery/carriers/catalogue |
| [`api/carriers-connect.md`](api/carriers-connect.md) | POST /delivery/carriers |
| [`api/carriers-delete.md`](api/carriers-delete.md) | DELETE /delivery/carriers/:id |
| [`api/carriers-edit.md`](api/carriers-edit.md) | PATCH /delivery/carriers/:id |
| [`api/carriers-list.md`](api/carriers-list.md) | GET /delivery/carriers |
| [`api/carriers-read.md`](api/carriers-read.md) | GET /delivery/carriers/:id |
| [`api/carriers-refund-rates.md`](api/carriers-refund-rates.md) | PUT /delivery/carriers/:id/refund-rates |
| [`api/dispatch-100.md`](api/dispatch-100.md) | POST /orders/dispatch with 100 orders |
| [`api/dispatch-agents.md`](api/dispatch-agents.md) | GET /orders/dispatch/agents |
| [`api/dispatch-batch.md`](api/dispatch-batch.md) | GET /orders/dispatch/:batchId |
| [`api/dispatch.md`](api/dispatch.md) | POST /orders/dispatch |
| [`api/dispatch-orders.md`](api/dispatch-orders.md) | POST /orders/dispatch/orders |
| [`api/dispatch-preflight.md`](api/dispatch-preflight.md) | POST /orders/dispatch/preflight |
| [`api/order-carrier.md`](api/order-carrier.md) | PATCH /orders/:id/carrier |
| [`api/order-parcel.md`](api/order-parcel.md) | GET /orders/:id/parcel |

The opening note (« Ouverture du colis : autorisée » / « non autorisée ») goes to the carrier in the parcel and is not
stored or answered anywhere a Private Courier flow can show it: proven by `plugins/carriers/tests/unit/parcel-input.test.ts`,
not here.

## Screenshots

`screens/<name>-{ar,en}-{desktop,mobile}.png`, 64 files, at most 300 KB each, desktop 1280 × 800 and mobile
375 × 812. Statuses and facts no endpoint can produce are planted by SQL: a wrong phone on one order of each dispatch
dialog, one ticked order moved out of the caller's stores (the missing order; moved back after), and the status `Cancelled` on one dispatched order of each run (the cancelled-order warning).

## Browser checks

- a cancelled order whose parcel is at the carrier shows the recall warning
- a dispatch where nothing went says none was dispatched, not a success
- a member without orders.dispatch (0 row checkboxes on the list) was looked at on the list and on a confirmed and a dispatched order
- catalogue: a coming-soon system does not open a form
- connect form: submitting without an employee is refused under the field
- dispatch dialog: an order it cannot read is named by its number and the reason
- dispatch dialog: the order's own carrier is preselected
- every shot: dir of the display language, no banned name, no "Page not found", no untranslated message id
- keyboard only: the dialog opens, an agent is chosen, the order is sent, the answer is read and it closes
- order page, after Close: focus returns to the button
- order page, after Escape: focus returns to the button
- order page: Escape closes the dispatch dialog
- orders list bulk Dispatch, after Escape: focus returns to the button
- orders list: Escape closes the dispatch dialog
- results: 2 of 4 dispatched with a toast; the pending order and the wrong phone say why
- store settings: the connected account can be chosen as the default carrier

## Findings printed by the run (not failures)

## What was seen

Every PNG in `screens/` was opened and looked at (64 files, image commit `582e5029`). No reference-product name, no third-party
product name or logo (the header's assistant is our own "CodShop Assistant"), no untranslated message id. Carrier company names
are in Latin letters and read in the right order inside Arabic lines ("48HR 2 Express", "منصة Yalidine"). The Arabic
screens say «وكيل التوصيل» and «بانتظار التسليم إلى المكتب».

| Files (`-{ar,en}-{desktop,mobile}`) | Seen |
| --- | --- |
| `dash-carriers-empty` | Tab, button and empty sentence; nothing cut; Arabic mirrored. |
| `dash-carriers-catalogue` | Ten families, 1280 two columns, phone one; all but Private Courier say "Coming soon" / «قريبًا». The greyed names and the small "Coming soon" are faint (disabled controls, so outside the AA text rule). |
| `dash-carriers-connect-form`, `dash-carriers-form-refusal` | Employee select, optional name, opening note switch, allow / don't allow, two weight fields. The refusal shows under the employee field and above the buttons. Nothing cut at 375. |
| `dash-carriers-list` | Courier account and "48HR 2 Express", assignee, Active, date, row menu; cards on a phone. |
| `dash-carriers-rates`, `dash-carriers-delete` | Fit at 375; numbers left to right. The delete text speaks of "saved credentials", which a Private Courier has none of. |
| `dash-store-default-carrier` | "48HR 2 Express" chosen. The English field says "Default carrier" where the rest says "Delivery agent". The pricing option keeps its Arabic data name on the English screen (not from this session). |
| `dash-orders-bulk-dispatch` | Bulk bar with Dispatch / «إرسال للشحن». On a phone the order cards are a little wider than the screen, so one card border and part of the status badge are cut at the edge (`ar` left, `en` right). `docs/evidence/P4.S2/screens/bulk-bar-ar-mobile.png` shows the same edge, so it predates this session. |
| `dash-dispatch-dialog` | Four orders, lines, agent per order; the order's own carrier preselected on the first. |
| `dash-dispatch-results` | Toast "Successfully dispatched 2 out of 4 order(s)", two Dispatched, "not confirmed" and "phone not valid" in red. |
| `dash-dispatch-missing-order` | The order that left the caller's reach is named by its number with the reason; the other can still be sent. |
| `dash-dispatch-none-sent` | Toast "None of the 2 order(s) was dispatched" with the error icon, both reasons listed. |
| `dash-order-shipment-before`, `-after` | Card with the carrier select and "Not dispatched yet", then agent, state, tracking number, tracking status, opening, both dates. After dispatch the header's delivery badge says "In transit" / «في الطريق» while the card says "To be dropped at the desk" / «بانتظار التسليم إلى المكتب». |
| `dash-order-cancelled-parcel` | The recall warning above the shipment facts, readable in both languages. The status was planted by SQL, so the timeline still ends at Dispatched. |

In Arabic the buyer's address "1 Rue Didouche" shows as "Rue Didouche 1" (order page, not from this session).

Keyboard and permission checks (desktop, English; also listed under "Browser checks"): Escape closes the dialog from the
order page and from the bulk bar, focus returns to the button that opened it, and the dialog can be opened, filled, sent,
read and closed with the keyboard alone. The seeded orders clerk (`orders.view` and `orders.view-all`, no
`orders.dispatch`) has no row checkboxes, no Dispatch button and no shipment card.
