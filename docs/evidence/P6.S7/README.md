# Evidence for P6.S7 (packs use the stock of their products)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P6.S7.sh` (with
`P6.S7-api.sh`, `P6.S7-orders.sh`, `P6.S7-shots.sh`, `P6.S7-shop-screens.mjs`, `P6.S7-screens.mjs` and
`scripts/evidence/lib/*`). Data is synthetic.

- Image tagged `cod-platform:evidence-6cbd2b92`, last image-relevant commit `6cbd2b92403d4924d9886e6da7bbdfc95fce88cb`.
- An order of 200 different packed products was placed in **7250 ms** on the runner.

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/abandoned-checkout.md`](api/abandoned-checkout.md) | POST /api/store/abandoned-checkouts and abandonedCheckouts, with a pack |
| [`api/cart-quote.md`](api/cart-quote.md) | POST /api/store/cart-quote with a pack |
| [`api/edit-colour.md`](api/edit-colour.md) | POST /orders/:id/edit-preview and /edit, another colour in a pack |
| [`api/held-order.md`](api/held-order.md) | GET /spam/held with a pack |
| [`api/largest-order.md`](api/largest-order.md) | POST /orders with 200 different packed products |
| [`api/pack-as-addon.md`](api/pack-as-addon.md) | POST /offers with a pack as the add-on |
| [`api/pack-options.md`](api/pack-options.md) | GET /catalog/packs/:variantId/options |
| [`api/place-order.md`](api/place-order.md) | POST /api/store/orders with a pack |
| [`api/product-page.md`](api/product-page.md) | GET /store/product/:slug of a pack |
| [`api/return-one-product.md`](api/return-one-product.md) | POST /orders/:id/returns, one product of a pack |
| [`api/stock.md`](api/stock.md) | The stock of a pack's products, from the order to the return |
| [`api/store-pack.md`](api/store-pack.md) | GET /store/pack/:variantId |

## Screenshots

`screens/shop-<name>-{ar,en,fr}-{desktop,mobile}.png` (1280 and 390 wide), `screens/dashboard-<name>-{ar,en}-{desktop,mobile}.png`
(1280 and 375 wide) and `screens/label.png`, the printed label of a parcel with packs.

## Findings printed by the run (not failures)



# P6.S7: packs in the dashboard

## Lists changed (plan before the pictures; nothing below has been seen in a browser yet)

| List | Who reads it, to do what | What changes | On a phone |
| --- | --- | --- | --- |
| Order page, products card | The agent who confirms, then whoever packs the parcel: "what do I put in the box?" | Under a pack: its products with units, SKU, share of the price, and the short-of-stock label on the product that is short. No new column. | Stays in the name cell, which wraps |
| Order forms, product lines | The agent on the phone with the buyer: "is this what they want, and why can't I save?" | Under a pack: its products and "Choose products". Each line says its own problem. | The row's buttons wrap under the name |
| Goods coming back, exchange | The agent who takes goods back: "which of these two shirts?" | Each product of a pack says what the pack holds, so two colours of one pack read differently, on screen and to a screen reader | One line of small text that wraps |
| Held orders | The reviewer: "is this a real order?" | The products ordered, and what is in each pack, under the total | A list of its own between the reasons and the place |

Answers that hold for all four:

- **Order and columns** stay as they are: a pack is one row, its products are facts of that row, not rows to sort or tick.
- **One pack's contents** are shown, headed "In the pack"; "Per pack" when the line has several.
- **Long names** wrap and never widen the page; units come first so they line up.
- **Nothing is told by colour alone:** a short product and a line with a problem say it in words.
- **Empty and removed:** a product deleted since reads "Deleted product"; an order from before contents were kept shows
  the pack alone.

## Pictures looked at (2026-12-29, run 52429979183)

All pictures were opened except `shop-two-units-split-fr-desktop.png`. Own branding only, no raw text keys, Arabic runs right to left, nothing is wider than the page.

| Screen | Seen |
| --- | --- |
| Shop: picker, split, missing choice, sold-out choice | One unit has plain buttons; two units have a tap, − and +; the order buttons wait and name what is missing; the missing part has the focus; a sold-out colour says so in words |
| Shop: the pack has changed | The notice stands directly above the order button on one phone screen |
| Shop: cart and summary | Two colours of one pack are two lines; the summary lists what each pack holds |
| Shop: the cart asks again | The picker opens in the cart line. The line is called "Item" because the script plants a line without the name a real cart saves with it |
| Order form | The refused line says "Choose the products of this pack" and the create button stays closed with its reason |
| Pack dialog, order page, held order | One pack's products with units; the product that is short is marked, not only the order |
| Goods coming back, return to process | Each product names its pack and what that pack holds |
| Label | Each pack with its own products under it |

Small flaw, kept: with an English dashboard and Arabic product names, "2 ×" can stand at the end of a line, away from its product.
