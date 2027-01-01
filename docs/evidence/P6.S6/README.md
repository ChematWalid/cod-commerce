# Evidence for P6.S6 (partly accepted parcels)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P6.S6.sh` (with
`P6.S6-api.sh`, `P6.S6-screens.mjs`, the order helpers of `P6.S7-api.sh` and `P6.S7-orders.sh`, and
`scripts/evidence/lib/*`). Data is synthetic.

[`readers.md`](readers.md), written by hand: every reader of an order's money and goods, and whether it follows what the buyer kept.

**No carrier was called.** Most parcels go with the browser tests' made-up carrier that takes goods back
(`apps/server/tests/browser/exchange-carrier.cjs`), whose ends staff record. One goes to a synthetic carrier
(`P5.S7-carrier-stub.mjs`) that answers "Partiel". Neither shows what a real carrier says.

- Image tagged `cod-platform:evidence-b6c29471`, last image-relevant commit `b6c294718ff73773d5047b49dce7321f0268932f`.

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/acceptance-form.md`](api/acceptance-form.md) | GET /orders/:id/acceptance |
| [`api/acceptance-quote.md`](api/acceptance-quote.md) | POST /orders/:id/acceptance-quote |
| [`api/acceptance-record.md`](api/acceptance-record.md) | PUT /orders/:id/acceptance |
| [`api/acceptance-undo.md`](api/acceptance-undo.md) | POST /orders/:id/acceptance/undo |
| [`api/arrived-first.md`](api/arrived-first.md) | PUT /orders/returns/:id/arrived-first |

## Screenshots

`screens/<name>-{ar,en}-{desktop,mobile}.png` (1280 and 375 wide).

| Screen | What it shows |
| --- | --- |
| `dialog-empty`, `dialog-one-refused` | What the buyer kept: as it opens, then with one of three shirts refused |
| `dialog-pack` | The same for a pack, each of its products counted alone |
| `dialog-exchange` | An exchange: what is collected and given back, worked out by the server |
| `dialog-returned-parcel` | A parcel that came back: only the cash is asked |
| `dialog-nothing-paid`, `order-back-unpaid` | The answer that the buyer paid nothing, and the order page after it |
| `dialog-everything-kept`, `order-everything-kept` | The answer that the buyer kept and paid for everything, and the order page after it |
| `dialog-correction`, `dialog-undo` | A correction with its reason, and the question before it is taken back |
| `dialog-contradicted-returns` | The processed return that a correction would undo |
| `dialog-no-permission` | The same dialog for a member without either key |
| `order-partly-accepted` | The order page: the card, the refused unit and the cash beside the total |
| `order-returned-exchange-paid` | An exchange that came back, for which the buyer paid the delivery |
| `menu-record`, `menu-correct` | The entries of the order's menu |
| `paid-in-full-goods-back`, `paid-in-full-exchange` | "Did the buyer pay for everything?", from both entries |
| `orders-list`, `tracking-list`, `customer-orders` | The mark and the cash collected in each list |
| `drawer-delivered`, `drawer-returned` | The parcel's drawer with its question |
| `drawer-carrier-says-partial` | The drawer of a parcel whose carrier says "Partiel" |
| `return-short`, `return-paid-one-arrived` | A return with one unit missing, before and after "The one that arrived is the paid one" |

## Findings printed by the run (not failures)



# P6.S6: partly accepted orders in the dashboard

## Lists changed

| List | Who reads it, to do what | What changes | On a phone |
| --- | --- | --- | --- |
| Order page, products card | The agent who checks a parcel: "what did the buyer send back?" | Under a product, and under each product of a pack, the units the buyer refused. No new column. | Stays in the name cell, which wraps |
| Orders list | The agent or manager: "which orders brought in less than their total?" | The mark "Partly accepted" under the customer's name, and the cash collected under the total when it differs | Both stay in the order's card |
| Tracking list and drawer | Whoever follows parcels: "how did it end, and what was paid?" | The same mark under the status; the order's total, with the cash under it when it differs | In the parcel's card, under "Total" |
| A customer's orders | Whoever answers a buyer: "what did they really pay?" | The cash collected under the total when it differs | The total cell wraps |
| Dialog, products kept | Whoever counted the parcel: "how many of each did they keep?" | One number for each product; a pack's products stand under its name | The number wraps under the name |

Answers that hold for all of them:

- **Order and columns** stay as they are; a fact that most orders do not have is a line in a cell, not a column.
- **Total and cash** are never confused: the total stays first, and the cash carries its own word ("Collected").
- **Nothing is told by colour alone:** the mark and the refused units are words.
- **Long names** wrap and never widen the page.
- **Ordinary orders** look as before: no mark, no second amount.

## Pictures looked at

All 92 pictures of the first run (commit d816a4796) were opened, on 2026-12-29: 23 screens, Arabic and English, desktop and phone.

- **Right:** no untranslated text, no third-party name or logo, Arabic aligned to the right with numbers and phone numbers in order. The example (3 500 ordered, 2 500 collected) reads the same on the order page, both lists and the customer's page. A returned parcel shows what was paid, or 0.
- **Fixed after looking:** the copy button beside a long tracking number was cut off at the edge of the phone in the parcel's drawer. After "The one that arrived is the paid one", the message promised a refund that nothing works out before P6.S3 merges; it now says "Saved."
- **Left as it is:** a field label that needs two lines on a phone has tight lines; the label is the shell's and the same on every form. The orders list writes "DZD 3,500" where the other screens write "3,500 DA", as it did before this session.
- **Added for issue 848** (commit 4e295a9fa, opened on 2027-01-01): `dialog-nothing-paid`, `order-back-unpaid` and a new `dialog-returned-parcel`. The order shows 0 DA collected and one return; the Arabic is aligned to the right.
- **Added for issue 871** (commit 9e62046aa, opened on 2027-01-01): `dialog-everything-kept` and `order-everything-kept`. The order reads as any delivered order, with the full total, no card and no mark; the timeline says who answered and when.
