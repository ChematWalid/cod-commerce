# P6.S6: who reads an order's money and goods

Every use of an order's `total`, `itemCount`, `items`, `collect` and `quantity` in `plugins/` and `packages/shared`
(`git grep`, 2026-12-29; tests, screens and unrelated `total`s such as page counts left out).

- **Follows**: it says what the buyer kept or paid once that is recorded.
- **Stays**: it says what was ordered, sent or priced, which an acceptance does not change.

"Changed here" marks the readers that did not follow before Task 5.

## The rules everything else reads

| File | What it means | Verdict | Why |
|---|---|---|---|
| `packages/shared/src/returns/cash.ts` | The cash really collected | Follows | The one rule (D6301), with its SQL twin |
| `packages/shared/src/returns/exchange.ts` `cashToCollectOf` | What the courier asks for, then what was collected | Follows | 0 for a parcel that came back or was lost without cash (D6623) |
| `packages/shared/src/returns/exchange.ts` `orderExchangeOf` | An exchange's credit, collected and owed | Follows | Works from `acceptedTotal` |
| `packages/shared/src/returns/goods-paid.ts` | What was paid for the goods, and each unit's share | Follows | Kept units only |
| `plugins/order-intake/domain/order-units.ts` | The units of an order | Follows | Carries `acceptedQuantity`; now also counts the refused ones |

## Order page, lists, export, customer page

| File | What it means | Verdict | Why |
|---|---|---|---|
| `order-intake/infrastructure/cod-order.reader.ts` `findById` | The order the page and its actions read | Follows, changed here | `outcome`: cash collected, what was recorded, whether it can be |
| `order-intake/domain/order-goods.ts` `storedItemOf` | Lines and pack products of the page | Follows, changed here | `quantity` as ordered, `refusedQuantity` beside it |
| `order-ops/domain/detail/read-model.ts` | Totals, lines and pills | Follows, changed here | Subtotal, delivery, total and item count stay; `collected`, `refusedQuantity` and the pills follow |
| `order-ops/domain/detail/allowed-actions.ts` | What a member may do | Follows, changed here | `record_acceptance`, `correct_acceptance`; never by the payout state (D6606) |
| `order-ops/dashboard/order-detail/` totals and exchange money | The money on the page | Follows, changed here | Cash collected beside the total; an exchange that came back says what the buyer paid |
| `order-intake/infrastructure/cod-order-list.repository.ts` `collect` | The list's, the tracking list's and the export's cash | Follows | From `cashToCollectOf`; the mark `isPartlyAccepted` is new |
| `order-intake/infrastructure/cod-order-list.repository.ts` `total`, `itemCount`; list filters on item count | What was ordered | Stays | The cash stands beside it |
| `order-intake/api/schema.ts` `codOrders` (`CodOrderRow`) | `total` and `itemCount` of the Admin API's plain order list | Stays | What was ordered; `codOrderList` is the one with the cash and the mark |
| `order-intake/infrastructure/cod-order.reader.ts` `exportFactsOf` | Subtotal and offers of an export row | Stays; `refusedUnits` changed here | Ordered values stay ordered |
| `order-ops/domain/order-export.ts`, `delivery-export-row.ts` | The columns of a file | Follows, changed here | `collect` followed; `refusedUnits` is new; item count, subtotal and total stay |
| `order-intake/infrastructure/buyer-orders.reader.ts` `statsOf` | A customer's "spent" | Follows | `collectedCashSql` |
| `order-intake/infrastructure/buyer-orders.reader.ts` `ordersOf`, `customers/domain/customer-row.ts`, `packages/shared/src/customers/detail.ts` | A customer's orders | Follows, changed here | `collected` and the mark beside the ordered total |
| `order-intake/infrastructure/cod-order.reader.ts` `phoneHistoryOf`, `packages/shared/src/order-edit/client-history.ts` | The latest orders of a phone | Stays | Says what each order was worth; no screen shows this amount |
| `tracking/infrastructure/tracked-row.ts` `total` | The cash of a tracking row | Follows | It is the list's `collect` |
| `tracking/infrastructure/tracked-row.ts` `orderTotal`, `isPartlyAccepted` | What was ordered, and the mark | Follows, changed here | The list and the drawer show the mark, and the cash beside the total where the two differ |
| `tracking/infrastructure/tracked-row.ts` `products` | What the parcel holds | Stays | What was sent; the mark beside it says that the buyer kept only a part |

## Parcels and carriers

| File | What it means | Verdict | Why |
|---|---|---|---|
| `tracking/domain/labels/label-model.ts`, `infrastructure/labels/label-reads.adapter.ts` | The goods on a label | Follows, changed here | A label printed again lists the kept units |
| The same, `collect` | The cash on a label | Follows | From `cashToCollectOf` |
| `order-intake/infrastructure/cod-order-dispatch.reader.ts` `quantity` | What a parcel is sent with | Stays | `refusedQuantity` stands beside it, for the label |
| `carriers/domain/parcel-input.ts` and the carrier adapters | What a carrier is asked to carry, and its hash | Stays | Names its fields, so the new one is in neither |
| `order-ops/infrastructure/vendure/fulfilment-*`, `pack-units.reader.ts` | The units that leave the shelf | Stays | They left; the refused return brings them back |

## Returns, stock and finance

| File | What it means | Verdict | Why |
|---|---|---|---|
| `returns/domain/units.ts` `unitsLeftOf` | The units a return or an exchange may take | Follows | The refused units are held by a return (D6610) |
| `returns/application/exchange-credit.ts` | The credit of goods given back | Follows | `goodsPaidOf` and `goodsShareOf` over kept units |
| `returns/application/exchange.service.ts` `unitPrice` | The price a unit was sold at, on the exchange form | Stays | The credit beside it is the server's quote |
| `returns/infrastructure/returns-reads.adapter.ts` | The units a return expects | Stays | The return's own units, never the order's |
| `order-intake/infrastructure/held-orders.sql.ts`, `cod-order-cash.reader.ts` held cash | The cash a carrier holds | Follows | `collectedCashSql` |
| `order-intake/infrastructure/cod-order-cash.reader.ts` cash on the road | What couriers will still ask for | Stays | Only parcels that have not ended; an acceptance needs an ended one |
| `order-intake/infrastructure/order-stock.sql.ts`, `vendure/held-units.ts`, `inventory/` | Units on the shelf, held or sold | Stays | They read stock moves, which the refused return makes |

## Before the parcel leaves

| File | What it means | Verdict | Why |
|---|---|---|---|
| `order-intake` intake, `cod-order.projector.ts`, `cod-order.writer.ts`, abandoned checkouts, `packages/shared/src/events/order-placed.ts` | An order as it is placed | Stays | Nothing was delivered yet |
| `order-ops/domain/edit/`, `merge/`, `upsell/`, discounts | Changing an order | Stays | No goods or price of a delivered order can be edited |
| `order-intake/infrastructure/cod-order-copy.reader.ts`, `order-ops/domain/duplicate.ts` | Copying an order | Stays | The buyer orders the same goods again |
| `distribution/domain/rule-match.ts` | Whom an order goes to | Stays | Decided when it is placed |
| `spam/domain/`, `order-intake/infrastructure/order-samples.repository.ts` | What a rule weighs | Stays | What was ordered; the buyer took the parcel (D6616) |

## Open

`plugins/offers/domain/performance.ts` adds up `total` as `deliveredRevenue`. No source feeds it yet, so nothing is
wrong today: issue 812 has whoever connects it read the cash collected instead.
