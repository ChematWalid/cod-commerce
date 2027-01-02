# Evidence for P6.S3 (wallets, collections, refunds and lost parcels)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P6.S3.sh` (with
`P6.S3-api.sh`, `P6.S3-dues.sh`, `P6.S3-cash.sh`, `P6.S3-stock.sh`, `P6.S3-screens.mjs`, `P6.S3-stock-screens.mjs`, the order helpers of `P6.S6-api.sh`, and `scripts/evidence/lib/*`). Data is
synthetic.

**No carrier was called.** The parcels go with the browser tests' made-up carrier
(`apps/server/tests/browser/exchange-carrier.cjs`), whose ends staff record. Two orders were moved two days back in the
database, so that an opening balance has something to settle.

- Image tagged `cod-platform:evidence-bfa8b31e`, last image-relevant commit `bfa8b31e2829eda579b2e3a5f0ecc67ea087092c`.

## API transcripts

One per finance route, and the correction of a stock entry: what it answers, the refusals that matter, a member without the permission (403), and another
business where the route names a row (404).

| File | Endpoint |
| --- | --- |
| [`api/carrier-cash.md`](api/carrier-cash.md) | GET /finance/cashout/delivery/summary |
| [`api/charge-correction.md`](api/charge-correction.md) | POST /finance/carriers/:agentId/charges/:entryId/correction |
| [`api/charge-payment.md`](api/charge-payment.md) | POST /finance/carriers/:agentId/charges/payments |
| [`api/charge-undo.md`](api/charge-undo.md) | POST /finance/carriers/:agentId/charges/:entryId/undo |
| [`api/charges.md`](api/charges.md) | GET /finance/carriers/:agentId/charges |
| [`api/collection-preview.md`](api/collection-preview.md) | POST /finance/cashout/delivery/preview |
| [`api/collection-record.md`](api/collection-record.md) | POST /finance/cashout/delivery |
| [`api/collection-undo.md`](api/collection-undo.md) | POST /finance/cashout/delivery/:collectionId/undo |
| [`api/collections.md`](api/collections.md) | GET /finance/cashout/delivery/payouts |
| [`api/compensation-entries.md`](api/compensation-entries.md) | POST /finance/compensations/:id/entries |
| [`api/compensations.md`](api/compensations.md) | GET /finance/compensations |
| [`api/held-orders.md`](api/held-orders.md) | GET /finance/cashout/delivery/:agentId/orders |
| [`api/money-map.md`](api/money-map.md) | GET /finance/money-map |
| [`api/movements.md`](api/movements.md) | POST /finance/movements |
| [`api/opening-balance.md`](api/opening-balance.md) | POST /finance/cashout/delivery/opening-balance |
| [`api/outlook.md`](api/outlook.md) | GET /finance/outlook |
| [`api/refund-entries.md`](api/refund-entries.md) | POST /finance/refunds/:id/entries |
| [`api/refunds.md`](api/refunds.md) | GET /finance/refunds |
| [`api/settings-change.md`](api/settings-change.md) | PUT /finance/settings |
| [`api/settings.md`](api/settings.md) | GET /finance/settings |
| [`api/stock-entry-corrections.md`](api/stock-entry-corrections.md) | POST /inventory/entries/:id/correct |
| [`api/transactions.md`](api/transactions.md) | GET /finance/transactions |
| [`api/transfers.md`](api/transfers.md) | POST /finance/transfers |
| [`api/wallet-balance.md`](api/wallet-balance.md) | POST /finance/wallets/:id/balance |
| [`api/wallet-change.md`](api/wallet-change.md) | PATCH /finance/wallets/:id |
| [`api/wallet-create.md`](api/wallet-create.md) | POST /finance/wallets |
| [`api/wallets.md`](api/wallets.md) | GET /finance/wallets |

## Screenshots

`screens/<name>-{ar,en}-{desktop,mobile}.png` (1280 and 375 wide).

| Screen | What it shows |
| --- | --- |
| `wallets`, `ledger` | The money map with the wallets, and the list of money in and out |
| `carrier-cash`, `to-give-back`, `lost-parcels` | The three other tabs with rows |
| `collection-difference` | A collection 500 short, with its two reasons |
| `collection-options` | "More options": the wallet, the day the money was received, the charges and the orders in it |
| `write-off-note`, `write-off-refused` | "Not into a wallet": the owner is asked for a note, a member who only records collections can't record it |
| `opening-balance` | What was settled before the app was used |
| `charges`, `charge-billed-another` | What a delivery company charges, and correcting a return fee |
| `charge-lost-parcel` | The lost parcel that "See the lost parcel" opens |
| `refund-pay`, `refunds-overpaid`, `refunds-to-review` | A refund to pay, one paid too much, one to review |
| `refund-given-elsewhere` | A refund with nothing left to pay: the buyer already got it on another refund of the order |
| `lost-received`, `lost-found-again` | A compensation received, and one to give back since the parcel was found (`lost-parcels` lists one still expected) |
| `return-refunds-link`, `exchange-refunds-link` | The links to the refunds from a return and from an exchange |
| `stock-already-paid` | Goods that were paid already, on the stock entry form |
| `stock-entry-correct` | Correcting a stock entry: how many units really came |
| `stock-entry-corrected` | Two corrected entries: 90 units left the shelf, and a shelf counted since was left as it was |
| `stock-entry-ledger` | The purchase, and the money its correction brought back |
| `role-cash-keys`, `role-due-keys` | The finance permissions in the role editor |
| `empty-tab`, `no-permission` | A tab with nothing in it, and the page for a member without a finance permission |
| `tracking-payout-refused`, `tracking-payout-cleared` | A saved tracking link with `payout=`, opened by a member without `finance.carrier-cash.view`, then with the filter cleared |

## Findings printed by the run (not failures)




## What was seen

Every picture was opened (2027-01-02), Arabic and English, desktop and phone. Arabic runs from right to left, amounts and dates stay readable inside it, nothing is cut off or untranslated, no product name but ours is shown. Names of products, members and notes are test data in English. On a phone the tab bar scrolls sideways inside itself; the page does not.
