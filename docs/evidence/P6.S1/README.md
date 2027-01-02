# Evidence for P6.S1 (inventory: counting, adding, adjusting, editing, stop counting, list, tiles, history, stock sheet, sold out follows stock, lost parcels, corrected ends, short on stock, orders of a product no longer sold, parcels in doubt, orders of found parcels, missing units, changed options)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P6.S1.sh` (with `P6.S1-api.sh`, `P6.S1-stock-reads.sh`, `P6.S1-stock-sheet.sh` and
`P6.S1-outbox.sh`, `P6.S1-sold-out.sh`, `P6.S1-sold-out-screens.mjs`, `P6.S1-parcel-ends.sh`, `P6.S1-parcel-ends-screens.mjs`, `P6.S1-short-stock.sh`, `P6.S1-short-stock-screens.mjs`, `P6.S1-gone-products.sh`, `P6.S1-gone-products-screens.mjs`, `P6.S1-in-doubt.sh`, `P6.S1-count-in-doubt.sh`, `P6.S1-found-order.sh`, `P6.S1-found-order-screens.mjs`, `P6.S1-stock-screens.sh`, `P6.S1-stock-screens.mjs`, `P6.S1-in-doubt-screens.mjs`, `P6.S1-missing.sh`, `P6.S1-missing-screens.mjs`, `P6.S1-options.sh`, `P6.S1-options-screens.mjs` and `scripts/evidence/lib/*`). Data is synthetic.

Set by SQL, because a run can't wait for it:

- one stock total, to reach the largest countable figure;
- delivery to two wilayas, switched off and on again;
- the last report of two parcels, 20 days back in one statement, so that their carrier has been silent long enough;
- the day some units went missing, 12 days back;
- one option removed and one product deleted while they have units, which no screen or API does any more;
- the number a carrier found for four parcels, because the synthetic carrier can't be asked about a parcel by our reference.

**No carrier was called.** The api and the worker run with their one way out to carriers replaced by a client that only speaks to a synthetic carrier (`P5.S7-carrier-stub.mjs`), which reports three parcels delivered and gives no answer for thirteen. The other parcels go with a courier of the business, whose ends staff record.

## Operations

[`ops/outbox-retry.md`](ops/outbox-retry.md): a failed stock event put back with the runbook's command.

- Image tagged `cod-platform:evidence-0f08256f`, last image-relevant commit `0f08256ff816678e4ae2e5791be8764799d50bc5`.

## Screens

Sold out follows stock, in [`screens/`](screens/): the dashboard (ar, en) and the storefront (ar, fr, en), desktop and 390 px.

Lost parcels and corrected ends, `screens/ends-<screen>-{ar,en}-{desktop,mobile}.png`, desktop and 390 px. Nothing is saved while they are taken; the parcels were brought there by the transcripts.

| Screen | What it shows |
| --- | --- |
| `possible-from` | An end the carrier reported, and the day from which staff may correct it |
| `lost-dialog` | Marking a parcel lost |
| `carrier-word` | The correction dialog of a silent carrier's end, with the carrier's word |
| `counted-since` | The correction dialog after the server named the return to undo, and the shelf counted since |
| `corrected` | The history of a parcel after its correction |
| `lost-parcel` | A lost parcel, with the reason |
| `orders-list` | "Returned, lost" in the orders list: a table on desktop, order cards on a phone |
| `lost-order` | The page of the lost order |
| `return-reversed` | The page of an order whose processed return was reversed |
| `silence-days` | Status customization, with the days a carrier must be silent |
| `member-ended`, `member-travelling` | The same drawers for a member without the keys: no button to correct or to mark lost |

Short on stock, `screens/short-<screen>-{ar,en}-{desktop,mobile}.png`, desktop and 390 px.

| Screen | What it shows |
| --- | --- |
| `list` | The orders list filtered to the orders that are short on stock, with its chip |
| `order` | A short order's page: not enough stock, and how many are left |
| `order-no-number`, `no-key` | The same page for a member who may not see stock, then for one without the stock warnings |
| `confirm` | The question before a short order is confirmed |
| `bulk` | The same before several orders are confirmed |
| `dispatch` | A dispatch refused because the stock is gone |

A product no longer sold, `screens/gone-product-<screen>-{ar,en}-{desktop,mobile}.png`, desktop and 375 px. Nothing is saved while they are taken.

| Screen | What it shows |
| --- | --- |
| `kept` | The edit form of such an order with another phone: the same total, and why there is no comparison with today's prices |
| `one-more-refused` | One more of it: refused on its line, and the order can't be saved |
| `unserved` | The order moved to a wilaya the store does not deliver to: refused, with the reason |
| `taken-out` | The same form once the product is removed: the new total and the change |

Parcels in doubt, `screens/doubt-<screen>-{ar,en}-{desktop,mobile}.png`, desktop and 390 px.

| Screen | What it shows |
| --- | --- |
| `choices` | The page of an order whose carrier did not answer: never sent, the carrier has it, or send again |
| `never-sent`, `has-it` | The two answers' dialogs, the second asking for the missing number |
| `found` | A parcel the carrier has although it was said never sent |
| `no-key` | The first page for a member who may not answer |
| `cancel-question`, `cancel-form` | Cancelling that order: was the parcel sent, then the cancel form after "never sent" |
| `cancel-shipped` | The same cancel after "yes, the carrier has it": shipped, not cancelled, with the way to the shipment |
| `cancel-needs-answer` | The same cancel for a member who may not answer |
| `count`, `count-needs-answer` | A count beside such a parcel: the question, and the units to leave out, then the same saved without an answer |
| `count-hidden` | The question for a member who may not open the order |
| `count-history` | The movements of the product, with each answer |
| `count-sheet` | The same product in a stock sheet: its row is left out |
| `filter` | The orders list filtered to the parcels in doubt |
| `stock` | The stock page, with the unit the carrier may have |

The order of a found parcel, `screens/found-order-<screen>-{ar,en}-{desktop,mobile}.png`, desktop and 390 px.

| Screen | What it shows |
| --- | --- |
| `notice`, `dialog` | A cancelled order whose parcel the carrier has after all, and the question before an order is made for it |
| `by-hand-notice`, `by-hand-dialog` | A parcel no order can follow, because its product was deleted (in the database: the catalogue refuses it while there is stock): the way to deal with it by hand, and the question whether the goods came back |
| `by-hand-counted` | The same dialog when a product was counted since: was it back at that count already? |
| `by-hand-history` | The order's history afterwards: the answer, who gave it, when, and the note |
| `by-hand-removed` | The stock list afterwards: the unit of a deleted product that came back, as a removed option |
| `first`, `made` | The first order and the order made for the parcel, each with the way to the other |
| `customer` | The buyer's page once that parcel was paid for: how much of "Spent" came from it, and the way to its order |

The stock and movements pages, `screens/stock-<screen>-{ar,en}-{desktop,mobile}.png`, desktop and 390 px.

| Screen | What it shows |
| --- | --- |
| `list`, `sizes` | The tiles and the first counted products (a phone shows all of them), then one product searched for, with its variants open |
| `sold-out`, `no-match` | The sold out tab, and a search that finds nothing |
| `loading`, `error`, `empty` | The list while it loads, when it fails, and in a store that counts nothing |
| `menu`, `edit`, `stop` | The menu of a row, the price and alert with a refused number, and the question before counting stops |
| `adjust`, `adjust-paid`, `adjust-refused` | An adjustment, one of goods already paid for (the wallet switch off), and one the shelf can't give |
| `add-pick`, `add`, `add-paid` | Adding stock: the product, its variants after "Apply to all", and the wallet switch off |
| `sheet-upload`, `sheet-not-sent`, `sheet-preview`, `sheet-stopped`, `sheet-result` | A stock sheet: the file, an upload the storage refused, every change and left-out row, a lost connection, and what was saved |
| `movements`, `movements-of-one`, `movements-paid` | Every movement, those of one variant, and an entry already paid for |
| `movements-no-match`, `movements-empty` | Filters that match nothing, and a store without movements |
| `view-only` | The list for a member who may only see stock: no price and no action |
| `no-key`, `movements-no-key` | Both pages for a member without the key |

Missing units, `screens/missing-<screen>-{ar,en}-{desktop,mobile}.png`, desktop and 390 px.

| Screen | What it shows |
| --- | --- |
| `list`, `by-carrier` | The units per delivery company and every row, then the rows of one company |
| `written-off` | What was written off |
| `dialog`, `dialog-asks` | Settling units, and the same saved without saying what happened |
| `dialog-location` | Found units put in another location than the one the parcel left from |
| `changed` | The refusal after a colleague settled one unit meanwhile: the new count, with the number and the note as typed |
| `empty` | A business with nothing missing |
| `view-only` | The list for a member who may only see it: no price and no way to settle |
| `no-key` | The page for a member without the key |

Changed options, `screens/options-<screen>-{ar,en}-{desktop,mobile}.png`, desktop and 390 px. Nothing is saved while they are taken.

| Screen | What it shows |
| --- | --- |
| `become` | A product with 40 in stock gets sizes: what is the old option now? |
| `has-stock` | An option with stock that is taken away with nothing new: what is left, and where |
| `move`, `move-refused` | Moving units to another option while an order holds 5 of them, and the refusal between two buy prices |
| `removed` | An option removed before this check existed, whose units are still counted |
| `movements` | The movements, with the other option of each |

After each correction the transcripts read the order, its payments, returns, stock movements and stock from the database: no endpoint shows them together yet.

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/add.md`](api/add.md) | POST /inventory/add/:id |
| [`api/adjust-in-doubt.md`](api/adjust-in-doubt.md) | POST /inventory/adjust/:id, a parcel in doubt |
| [`api/adjust.md`](api/adjust.md) | POST /inventory/adjust/:id |
| [`api/batch.md`](api/batch.md) | POST /inventory/batch |
| [`api/cancel-in-doubt.md`](api/cancel-in-doubt.md) | POST /orders/cancel/:id, its parcel in doubt |
| [`api/confirm-short.md`](api/confirm-short.md) | POST /orders/confirm/:id, short on stock |
| [`api/correct-counted-since.md`](api/correct-counted-since.md) | POST /orders/tracking/:id/correct-end, stock counted since |
| [`api/correct-delivered-on-the-way.md`](api/correct-delivered-on-the-way.md) | POST /orders/tracking/:id/correct-end, delivered to on the way |
| [`api/correct-delivered-returned.md`](api/correct-delivered-returned.md) | POST /orders/tracking/:id/correct-end, delivered to returned |
| [`api/correct-lost-delivered.md`](api/correct-lost-delivered.md) | POST /orders/tracking/:id/correct-end, lost to delivered |
| [`api/correct-refused.md`](api/correct-refused.md) | POST /orders/tracking/:id/correct-end, refused |
| [`api/correct-returned-delivered.md`](api/correct-returned-delivered.md) | POST /orders/tracking/:id/correct-end, returned to delivered |
| [`api/count-in-doubt.md`](api/count-in-doubt.md) | GET /inventory/:id/count |
| [`api/customer-found-parcel.md`](api/customer-found-parcel.md) | GET /customers/:id, with the cash of a found parcel |
| [`api/dispatch-again-in-doubt.md`](api/dispatch-again-in-doubt.md) | POST /orders/dispatch, again while a parcel is in doubt |
| [`api/dispatch-short.md`](api/dispatch-short.md) | POST /orders/dispatch/preflight and /orders/dispatch, short on stock |
| [`api/edit-delivery.md`](api/edit-delivery.md) | POST /orders/:id/edit-preview and /edit, a place without a delivery price |
| [`api/edit-gone-product.md`](api/edit-gone-product.md) | POST /orders/:id/edit-preview and /edit, a product no longer sold |
| [`api/edit.md`](api/edit.md) | PATCH /inventory/:id |
| [`api/export.md`](api/export.md) | GET /inventory/export |
| [`api/found-parcel-order.md`](api/found-parcel-order.md) | A found parcel gets its own order |
| [`api/history.md`](api/history.md) | GET /inventory/history |
| [`api/import-confirm.md`](api/import-confirm.md) | POST /inventory/imports/:id/confirm |
| [`api/import-preview.md`](api/import-preview.md) | POST /inventory/imports/:id/preview |
| [`api/import-upload.md`](api/import-upload.md) | POST /inventory/imports |
| [`api/list.md`](api/list.md) | GET /inventory |
| [`api/missing-list.md`](api/missing-list.md) | GET /inventory/missing |
| [`api/missing-settle.md`](api/missing-settle.md) | POST /inventory/missing/:id/settle |
| [`api/option-becomes.md`](api/option-becomes.md) | PATCH /catalog/products/:id (becomes) |
| [`api/option-move.md`](api/option-move.md) | POST /inventory/:id/move-to-option |
| [`api/order-in-doubt.md`](api/order-in-doubt.md) | What waits while a parcel is in doubt |
| [`api/order-list-in-doubt.md`](api/order-list-in-doubt.md) | GET /orders?parcel=in-doubt |
| [`api/order-list-short.md`](api/order-list-short.md) | GET /orders?stock=short |
| [`api/order-stock.md`](api/order-stock.md) | GET /orders/:id/stock |
| [`api/parcel-by-hand-counted.md`](api/parcel-by-hand-counted.md) | POST /orders/:id/parcel-doubts/settle, a product counted since |
| [`api/parcel-by-hand.md`](api/parcel-by-hand.md) | POST /orders/:id/parcel-doubts/settle, dealt with by hand |
| [`api/parcel-doubts.md`](api/parcel-doubts.md) | GET /orders/:id/parcel-doubts |
| [`api/parcel-lost.md`](api/parcel-lost.md) | POST /orders/tracking/:id/lost |
| [`api/settle-doubt.md`](api/settle-doubt.md) | POST /orders/:id/parcel-doubts/settle |
| [`api/sold-out.md`](api/sold-out.md) | GET /catalog/products/:id, sold out follows stock |
| [`api/stop-orders.md`](api/stop-orders.md) | POST /catalog/sold-out-products/stop-orders and /resume-orders |
| [`api/stop.md`](api/stop.md) | POST /inventory/untrack/:id |
| [`api/stopped-order.md`](api/stopped-order.md) | POST /api/store/orders for a product whose orders are stopped |
| [`api/summary.md`](api/summary.md) | GET /inventory/summary |
| [`api/switch-refused.md`](api/switch-refused.md) | PATCH /catalog/products/:id, the sold-out switch of a counted product |
| [`api/units-in-doubt.md`](api/units-in-doubt.md) | GET /inventory, a product with a unit in doubt |
