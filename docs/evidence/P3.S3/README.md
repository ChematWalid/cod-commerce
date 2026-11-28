# Evidence for P3.S3 (product page, cash-on-delivery form, cart and checkout)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P3.S3.sh` (with
`P3.S3-api.sh` and `P3.S3-screens.mjs`); nothing here is hand-written except the "What was seen" notes. Data is
synthetic: the demo seed's businesses and stores (`demo.localhost` Arabic, `demo2.localhost` English, `second.localhost` French), plus
what the script writes over the Admin API: one checkout product with two sizes in the Arabic store (`قميص كتان للدفع عند الاستلام`)
and in the English store (`Linen shirt for cash on delivery`), each with a quantity offer (10 % off from 2 pieces, 20 % from 3) and a
discount code `SAVE10` (10 % off the product); a free-delivery offer in the French store; and delivery to wilaya
50 switched off in the Arabic and English stores' fee table. The buyer is made up (`Test Buyer`, `0555123456`).

- Image `cod-platform:local` (tagged `cod-platform:evidence-42f50c77`), from a tree with no uncommitted change outside docs and the evidence
  folders, last image-relevant commit `42f50c771c41759b640836f8cc244576a07ddd73`; the running storefront's `NEXT_DEPLOYMENT_ID` is `42f50c77`.
- Compose project `cod-evidence`: api, worker, storefront (host port 23001, `ORDER_SUBMIT_MODE=mock`,
  `APP_ENV=development`). Orders go to the storefront's local mock until P3.S4 (D3309); nothing is persisted.

## API transcripts

Store, business and channel ids are placeholders (`<STORE_DEMO>`, …); every assertion ran on the real values. Signed
calls show the signature headers redacted, and every `quoteToken` is `[REDACTED]` (the test hook value `mismatch`
excepted). Province bodies are cut by the script to the first communes; the checks ran on the whole body.

| File | Shows |
| --- | --- |
| [`api/store-shipping-quote.md`](api/store-shipping-quote.md) | `POST /store/shipping-quote` signed: Algiers home, desk and a commune with a desk; the closed wilaya 50 unresolved; another store's product id answered like an unknown id; `waive` ignored; malformed 400; unsigned 404; the 123-th call from one client IP within a minute 429 |
| [`api/store-cart-quote.md`](api/store-cart-quote.md) | `POST /store/cart-quote` signed: one piece (tier skipped, `no_tier_reached`), two pieces (tier applied, nudge to 3), two pieces with `SAVE10` (the code refused `not_combinable`), an unknown code rejected with the total unchanged, `SAVE10` lowering the total, free delivery in the French store, another store's variant `available: false` with no price and no token, a landline 400 |
| [`api/storefront-relay.md`](api/storefront-relay.md) | The same-origin relay on `demo.localhost`: shipping and cart quote 200 (with the api's `Date`), a client `storeId` dropped, a foreign `Origin` 403, no `Origin` with `Sec-Fetch-Site: cross-site` 403, a query string 400, `text/plain` 415, a body past 32 KiB 413; provinces list and Algiers 200, another store's `storeId` 400 |
| [`api/storefront-orders.md`](api/storefront-orders.md) | `POST /api/store/orders` (local mock): a draft with the token of a relayed cart quote 201 (`mock: true`, the quote's totals); the test token `mismatch` 409 with the fresh quote; a landline 400 |

## Screenshots

`screens/<store>-<screen>-<viewport>.png`: stores `ar` (`demo.localhost`, RTL) and `en` (`demo2.localhost`); desktop 1280 × 800 and
mobile 375 × 812 (scale 2, touch); viewport shots with `reducedMotion: reduce`. Screens, in a buyer's order:
`product-form` (two pieces, the form filled, Algiers and a commune labelled with its desk, the live prices of both
methods), `product-summary` (the server-priced summary with the tier discount and the nudge), `product-not-delivered`
(the closed wilaya 50), `product-quote-failed` (the cart quote answering 502, with the retry button),
`cart`, `checkout-code-rejected` (an unknown code), `checkout` (`SAVE10` applied), `checkout-total-changed`
(the order mock's 409) and `success`. 36 files, each at most 300 KB.

## Browser assertions in `scripts/evidence/P3.S3-screens.mjs`

- cart: the line added on the product page survives a reload and shows its name and server price
- checkout: an unknown code shows the localized "not found" refusal
- checkout: the code SAVE10 reads as accepted and the line price in the summary drops by 10 %
- every screen: <html> lang/dir of the store (ar rtl, en ltr), no raw message key or snowflake id, no third-party product or framework name, no sideways scroll
- failed quote: a 502 from the relay shows the localized notice with a retry button and disables the submit; after the relay recovers the form can submit again
- form: Algiers lists a commune labelled with the localized "desk available" ((desk available))
- form: Algiers lists a commune labelled with the localized "desk available" ((مكتب متوفر))
- not delivered: the closed wilaya 50 shows the localized notice and disables the submit
- product form: both delivery radios show their own live price (home and desk differ in Algiers)
- product summary: two pieces reach the tier, the nudge shows, and the shown total equals the cart-quote total
- success: confirming again places the (mock) order, opens /success with the order number, and empties the cart
- total changed: the order mock's 409 (test token "mismatch") shows the localized "total changed" notice and keeps the buyer on the form

## What was seen (§3a.17)

Every PNG of the run was opened and read by eye (2026-11-28). The checks below are the eye's; the script's own assertions
are listed above.

**Right on every screen:** the store's own name only (no third-party product or framework name); Arabic right to left
with the labels, radios and amounts mirrored, English left to right; every label translated; amounts in the store's
format (`5.760 د.ج`, `5,760 DA`); the commune of Algiers reads "الجزائر الوسطى (مكتب متوفر)" / "Alger Centre (desk
available)"; the home and desk radios carry their own live price (500 and 400); the summary's total is the quote's
(6.260 = 5.760 + 500 for two pieces at the 10 % tier) with the nudge "add one piece and save 1.920"; the closed wilaya,
the failed quote (with its "try again" link) and the total-changed notice show in red above the confirm button; the
checkout shows the refused `NOPE` ("does not exist") and the accepted `SAVE10` (2.880 instead of 3.200); the success page
shows the order number and the amount to pay on delivery.

**Fixed after the first look (re-shot 2026-11-28):** on a 375 px phone the name, phone, address and code fields now keep
the same gutter as the selects in both languages, and the code field with its "Apply" button fits the column; the closed
wilaya and the failed quote show the subtotal, the notice and a faded "Confirm order" button, with no "Total" and no
"To pay on delivery"; the cart line reads "Linen shirt for cash on delivery · Small" ("قميص كتان للدفع عند الاستلام ·
صغير") in one row with the image, the quantity, the price and an outlined "Remove" on desktop (the controls wrap under the
name on a phone); "Apply" sits beside the code field and every "Remove" uses the store's outlined button.

**Found while looking (not fixed in this run; for the session to fix or file):**

- Summary: the tier and the code are folded into the line price (2.880 for one piece with `SAVE10`); there is no
  discount line, so the saving is not shown as such (the quote's `discounts` array is empty for product-level offers).
- The success page's number is the mock's `mock-<uuid>`, long enough to wrap on a phone; P3.S4's intake gives the real
  number.
- Summary on a phone: the line price wraps its currency onto a second line ("5,760 / DA") beside a long product name;
  with the totals hidden, the subtotal row is the last row and so takes the total's bold.
