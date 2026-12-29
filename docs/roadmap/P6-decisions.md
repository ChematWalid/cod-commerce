# P6 decisions

## P6.S5
| # | Decision | Why | Cost if wrong |
|---|---|---|---|
| D6500 | Ad budget per day and ad cost per order are in USD (2 decimals); USD rate is DZD per USD (2 decimals); every other amount is whole DZD (ADR 0004). | Ads are bought in USD; the brief names a USD rate. | Change the two fields' unit and the formula. |
| D6501 | The calculation is one pure function in `packages/shared/src/simulator/`, used by the server (computed outputs, D6507) and the screen (live results). | One copy, no rule written in the dashboard (ADR 0017), no request per keystroke. | Add a preview endpoint. |
| D6502 | Fixed costs and staff are per day, like the ad budget; results are per day. | No invented month length. | Add a period field. |
| D6503 | Delivery fee difference is signed: buyer's delivery fee minus the carrier's charge, per delivered parcel. | The profit report's "Delivery net" is signed. Deviates from the brief's "non-negative money" for this one field. | Narrow the schema. |
| D6504 | Returned goods are restocked: a return costs packaging and the return fee, not the product. COD fee is flat DZD per delivered parcel. | second-pass: returns are a fee line, product cost is on sales. | Change the formula. |
| D6505 | Defaults are data in `plugins/simulator/infrastructure/study-defaults.json`: return fee 200 (second-pass "Automatic wallet ledger"), COD fee 0; USD rate is the newest study's, else empty. The seam for a later business setting is the one `defaults` use case: P6.S3/S4 reads its setting there. Carrier-account return fees are per carrier and delivery type, so they are not a business default. | Data, not constants; no invented exchange rate; no registry with nothing to register. | A few lines in `defaults`. |
| D6506 | Studies belong to the business (`storeId` null). Three keys of their own: `finance.study.view` (sensitive: shows buy prices and profit) for list, defaults and get; `finance.study.manage` for create and update; `finance.study.view` and `finance.study.manage` for duplicate, whose answer shows the source's figures; `finance.study.delete` (sensitive) for delete. Every route, reads included, needs its keys **on every active store of the business**. Built-in roles: Owner and Accountant hold all three, Manager all but delete; no custom role gets them. Create, update, duplicate and delete each write an activity entry in the same transaction (study id only, never its name or figures). At most 200 per business, listed without paging. Every change runs in one transaction that holds a Postgres advisory lock of the business (`pg_advisory_xact_lock`), so concurrent writers never pass 200. | A study spans the whole business and shows its costs, so one store's member may neither read nor change it. | Relax the store reach. |
| D6507 | No stored outputs: the server computes them from the inputs on every read, with the same function as the screen. Deviates from the brief's "outputs snapshot". | One source of truth; the list and the reopened study can never disagree. Reopened outputs are identical by determinism. | Add a column when history matters. |
| D6508 | The calculation uses exact `bigint` arithmetic; profit and cost per delivered are empty when they are not a safe integer. | Floating noise gave a zero margin a break-even of 0 and rounded exact halves down; extreme inputs gave figures of 1e22. | Revert the arithmetic. |
| D6509 | Create and duplicate need an `Idempotency-Key` header (a uuid, 400 `simulation.idempotency-key-required` without), as orders do (D4300). The key and a hash of the request are columns of the study, unique per business and looked up under the business lock of D6506. A repeated key answers 201 with the first study as it stands now: no second study, activity entry, counter or place in the 200, also when the list is full or a copy's source is gone. The same key for another request is 422 `simulation.idempotency-key-reused`. After a save with no answer the editor stays open; saving again repeats the first request with its key, then updates that study if the values changed since. The notice says trying again is safe. Update needs no key: repeating it writes the same values (and one more activity entry). | A timed-out save cost the draft or made a second study. Columns, not a claim table: the lock already serialises writers. | A deleted study frees its key, so a very late repeat creates it again; a separate key table would prevent that. |

## P6.S7
D6714, D6715 and D6729 are **not built yet** (Task 7, second PR). The full text of D6700 to D6729 is in `docs/roadmap/plans/P6.S7-plan.md`.

| # | Decision | Why | Cost if wrong |
|---|---|---|---|
| D6700 | A pack's line carries `contents`, the units of one pack, sorted by variant; other lines must not. The buyer picks for each unit of an open position; `shared_option` keeps one size. | One field answers which size and which pack was seen. | Later clients must send it. |
| D6701 | Pricing checks every line as sent, before equal lines merge; a refusal is listed in `lineProblems` with its `line`. | Every way of making an order goes through it. | — |
| D6702 | The quote token carries contents only inside the cart hash; a pack changed since is shown again to confirm. | The price does not depend on the choice. | — |
| D6703 | The engine prices per variant; `withContentsOf` then hands the contents back, gift units last. | Offers count packs, not choices. | Which of two equal packs is the gift follows cart order. |
| D6704 | Two keys: the cart key includes contents; the Vendure key adds `isPackContent`. | A red and a blue pack must not become two of one. | — |
| D6705 | `cod_order_item_component` holds each pack line's products, with `listPrice` and `shareTotal`. | Extra item rows would count a pack twice. | — |
| D6706 | Shares split the line's total by frozen `listPrice × quantity`, rest to the first by variant id. | Refunds must not move with later prices. | — |
| D6707 | `expandPackLine` is removed; `splitTotal` keeps its money part. | It was used nowhere. | — |
| D6708 | One price-0 Vendure line per packed variant, marked `isPackContent`. | Vendure's own stock code then works unchanged. | They show in Vendure's admin at 0 DZD. |
| D6709 | At most 5 000 units and 200 different packed products in an order. | Bounds the request, the spool and Vendure's arrays. | A bigger order needs two. |
| D6710 | `orderUnitsOf` is the one answer to "which units are in this order"; a unit is `{ itemId, componentId }`. | One place (D6132). | — |
| D6711 | What a pack allows is stored by id in `catalog_pack_option`; choices are read live. | Catalog cannot import catalog-packs. | — |
| D6712 | Choices are every live, enabled, not hidden variant; a pinned one may be hidden. | A new or deleted size counts at once. | — |
| D6713 | A pack that cannot be packed is `not-available`. | Nobody can send it. | — |
| D6714 | **Not built.** A pack is sold out when one of its positions cannot be filled. | One rule for products and packs. | See D6729. |
| D6715 | **Not built.** Inventory tells the storefront about the packs holding a variant whose sold-out answer flips. | A pack can be short when its product is not. | — |
| D6716 | A placed or held order keeps its contents. A variant no longer live answers `pack-changed` when the pack can still be filled, else `not-available` (amended in review). | Later pack changes change no order. | A wording change. |
| D6717 | A duplicate or exchange is checked against today's pack. | New goods leave the shelf now. | — |
| D6718 | A pack cannot be an add-on; saving such an offer is 422 (issue 779). | No add-on screen takes a choice. | A merchant waits. |
| D6719 | A return names `componentId` for a product of a pack; return lines and events stay per variant. | One line holds several goods. | — |
| D6720 | Credit for part of a pack is the worth of all units back, rounded down, less what was given before; the rule is `goodsShareOf`. | No dinar is lost to rounding. | — |
| D6721 | Cost needs nothing new; the pack's own variant writes no goods movement. | A row without a price would mark orders "Incomplete". | — |
| D6722 | Order page, label and carriers list the products; weight stays the pack's. | Somebody packs it. | Shorter names on some carriers. |
| D6723 | A pack is one item in counts, duplicates and rules; product filters also look inside. | The buyer ordered one thing. | — |
| D6724 | Orders with packs from before have no components; nothing is guessed, and repricing asks for the contents. | A guess would move real stock. | Test data is made again. |
| D6725 | Size values are matched by text only when the pack is saved; after that, by id. | Issue 773. | A renamed size takes the pack off sale. |
| D6726 | New key `orders.items.edit`: products, sizes, quantities, add-ons of a placed order; merge needs it too. | An address fix need not allow moving stock and money. | One more line in the role editor. |
| D6727 | The public page tells choices, units and whether each can be ordered; never stock left, part price or share. | The buyer must see what they buy. | — |
| D6728 | `OrderGoodsWriter` is the one writer of component rows and price-0 lines. | Two places could disagree. | — |
| D6729 | **Not built.** Packs have no "keep selling when out of stock"; each product's setting decides. | Two settings for one shelf could contradict. | A pack with the setting off may keep selling. |
| D6730 | `catalog_pack_option` and the component primary keys do not start with `businessId` (TypeORM limit; variant ids are global). | No clean other way. | None seen. |
| D6731 | A size mapped by `shared_option` stays sellable in the pack when hidden alone. | D6712: hiding stops selling it alone. | One clause in the reader. |
| D6732 | `INTAKE_SPOOL_MAX` is 30 000, was 50 000; a test ties it to the widest order. | The worst entry is 51 KB; the old cap was undersized already. | 503 past 30 000 orders waiting in one outage. |
| D6733 | An order over 200 packed products is refused at pricing, not allowed by a bigger request limit. | A cart that gets a price must be orderable without breaking the spool's size. | A wholesale order is split. |
| D6734 | A parcel may be opened only if the pack's own switch and every product allow it. | The pack is a product with its own switch; stricter is safe. | A buyer can't open some parcels. |
| D6735 | A nested list shows the contents of one pack, "per pack" when several; flat carrier lists keep totals. | The packer reads one box. | A wording change. |
| D6736 | A merge keeps the frozen list prices of contents either order had; the kept order wins for equal ones. | D6706. | Shares of merged packs follow today's prices. |
| D6737 | The Arabic word for a pack is حزمة everywhere. | One word for one thing. | A text change. |
| D6738 | An abandoned checkout keeps a pack's item and drops only the refused line's contents, and is sent again when contents become known. | Staff must still see the buyer and the products. | One more request per checkout. |
| D6739 | The outbox payload limit is 8 192 bytes (D104 and D5303 amended). | The largest return did not fit in 4 096. | Larger rows. |
| D6740 | `RETURN_PRODUCTS_MAX` is 255, derived from the pricing limits. | No order holds more different products. | — |
| D6741 | The pack mismatch check runs in order-ops' nightly read-model check, not in inventory. | P6.S1's daily check was never built. | Move it when that check exists. |
| D6742 | `cod_order_item_component` has `acceptedQuantity` (D6339). | The second to merge adds it. | One migration. |
| D6743 | The revert of the permission migration takes the key from every custom role, hand-given ones too. | The old code does not know the key. | Such keys are set again. |
| D6744 | Accepted: the order page's second catalogue read and the pack check's queries on every quote. | Batched, not growing per line. | Fix if a load run shows it. |
