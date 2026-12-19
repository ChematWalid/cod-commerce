# Evidence for P4.S3 (order detail, edit, discounts, agent upsell, create and duplicate, custom fields, client history)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P4.S3.sh` (with
`P4.S3-api.sh`, `P4.S3-screens.mjs` and the shared `scripts/evidence/lib/p3-s4-*`); nothing here is hand-written
except the "What was seen" notes. Data is synthetic: the demo seed's two businesses (the Arabic store `demo.localhost` is the
first business's, `second.localhost` the second's), one checkout product (`قميص كتان للدفع عند الاستلام`, 3,200 DZD) with a published
quantity offer (10 % from two pieces, 15 % and free delivery from three), a made-up buyer (`Amina Buyer`, `0555123456`)
and pending orders of the first store placed through the api's signed intake.

- Image `cod-platform:local` (tagged `cod-platform:evidence-01645ab3`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit `01645ab375a151655a18c72d046c0be799e4cd5a`; the running storefront's
  `NEXT_DEPLOYMENT_ID` is `01645ab3`.
- Compose project `cod-evidence`: api, worker, storefront (`APP_ENV=development`).

## API transcripts

Every call is the business owner's Admin session (`Authorization: Bearer`, redacted) with the store's channel token
(`vendure-token`, redacted). Store, business and channel ids are placeholders; every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [`api/order-detail.md`](api/order-detail.md) | `GET /orders/:id/detail` of a one-piece pending order, and of the same order after the edits |
| [`api/order-upsell.md`](api/order-upsell.md) | `offer-options` (the tiers above one piece), `reprice-preview`, then at two pieces and the switch to three (an `edit` with the option's total) |
| [`api/order-edit.md`](api/order-edit.md) | `edit-preview`, `edit` with a stale total (409, the fresh preview), then at the named total (200) |
| [`api/order-discounts.md`](api/order-discounts.md) | add a manual discount, one above the goods (422), a body with no note (400), remove it, remove it again (404) |
| [`api/order-contact.md`](api/order-contact.md) | `PATCH /orders/:id/contact` and an invalid phone (400) |
| [`api/order-custom-fields.md`](api/order-custom-fields.md) | the definitions (two fields, a refused one), the order's missing field, a bad value (400), both values |
| [`api/order-client-history.md`](api/order-client-history.md) | the buyer's counts and latest orders, a foreign phone (403) |
| [`api/order-create.md`](api/order-create.md) | quote, create (409 stale total, 400 no key, 201), the replay (the same order), the key reused for another cart (422), the duplicate prefill, the duplicate and its replay |
| [`api/order-isolation.md`](api/order-isolation.md) | the second business's owner: detail, options, edit, discount, contact, custom fields and history of the first business's order all 404 |

## Screenshots

`screens/<screen>-<language>-<viewport>.png` of the first business's owner on one one-piece pending order of the Arabic
store; `ar` is RTL, `en` LTR; desktop 1280 × 800 and mobile 375 × 812 (scale 2, touch, shot at CSS pixels);
`reducedMotion: reduce`. Screens: `detail` (`/cod-orders/<id>`, whole page with the upsell panel), `upsell` (the panel
alone), `create-empty` and `create-filled` (`/cod-orders/create`, a product added through the picker and a buyer typed,
nothing placed), `duplicate` (`/cod-orders/create?duplicate=<id>`, with its banner) and `edit`
(`/cod-orders/<id>/edit`). 24 files, each at most 300 KB.

## Browser assertions in `scripts/evidence/P4.S3-screens.mjs`

- desktop ar: detail with its upsell panel, create (empty, filled), duplicate with its banner, edit
- desktop en: detail with its upsell panel, create (empty, filled), duplicate with its banner, edit
- mobile ar: detail with its upsell panel, create (empty, filled), duplicate with its banner, edit
- mobile en: detail with its upsell panel, create (empty, filled), duplicate with its banner, edit


## What was seen (opened by eye, 2026-12-19, run at afaa351e)

- **detail-ar-desktop / detail-en-mobile:** header `#00000001` with Pending, Not shipped and Payment pending pills;
  Confirm, Edit order, a disabled Dispatch and More actions. The products table, the upsell card (now 1 pc · 3,700;
  2 pcs 6,260 "closest offer" +2,560; 3 pcs 8,160 "free delivery" +4,460), totals (3,200 + 500 = 3,700), the timeline
  with time in Pending, comments (empty state), the buyer panel (phone LTR, wilaya · commune (1601), 4 orders ·
  0 delivered · 0 returned, Edit contact), details (source Storefront, Unassigned) and order fields with the
  "Still missing: Preferred slot" notice. Arabic is mirrored correctly. On mobile everything stacks in one column, with
  no overflow.
- **upsell-ar-mobile:** both options, Arabic digits grouped, Switch buttons full width.
- **create-filled-ar-mobile:** store, one line, buyer filled, total 500 + 3,700. **Defects (#521):** the line repeats
  the product name ("title · title - small"), and the phone example's digit groups reorder in RTL.
- **duplicate-en-desktop:** "Copied from order #00000001" banner with the original total and today's total (3,700 each)
  and a prefilled form; Create order is enabled.
- **edit-en-desktop / edit-ar-mobile:** an unchanged form shows the stored total (delivery 500, total 3,700) and
  "Change something to save." with Save disabled. The delivery-price field is empty ("leave empty to use the store's
  price").
- Everywhere: no third-party branding. The product title is Arabic in English screens because that is the seed's data.
- Not opened one by one: the other 17 variants of these six screens (same components, other language or width). The
  script's checks (no raw message ids, `dir`, size ≤ 300 KB) passed on all 24.
