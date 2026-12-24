# Evidence for P5.S3 (returns, scanning and exchanges)

Transcripts and screenshots from a live server on GitHub, not from a local stack: browser run
[51522427343](https://github.com/ChematWalid/cod-commerce/actions/runs/51522427343) on commit `aaaf2d8b`, copied here by
`scripts/evidence/P5.S3.sh 51522427343`. Data is the synthetic demo seed. Only this file is hand-written.

**The carrier in the exchange screens is not real.** The only real adapter that exchanges parcels, Yalidine's, is
experimental and off, so the `exchange` part of `browser.yml` preloads a test-only one, "Test Carrier" (`apps/server/tests/browser/exchange-carrier.cjs`). It has
no network, and no production code knows it. All other screens use the Private Courier.

## API transcripts

One file per route in [`api/`](api), 13 in all, with the main refusals: amounts changed, exchange not possible, already
processed, nothing waiting, another business's return. Cookies and tokens are redacted.

## Screenshots

- `returns-*` and `dashboard-returns-*`: the returns list, empty and filled, the processing dialog, scanning.
- `exchange-*-ar-phone`: the order menu and page when the courier does not exchange, and "Goods are coming back".
- `exchange-walk-<screen>-{ar,en}-{1280,375}`: one exchange from the form to the return of the old goods;
  `dispatch-refused` is an exchange sent with another account, `conflict-original` and `conflict-exchange` the warning on
  both orders. For that warning the platform's superadmin moves the order to Returned while its parcel travels, which
  staff cannot do from these screens; nothing is planted by SQL.

## What was seen (every picture opened, 2026-12-24)

- Amounts are the ones worked out by hand: 2 shirts at 2,500 come back, a bottle at 1,500 goes out with 500 delivery:
  credit 5,000, to collect 0, to give back 3,000. The second exchange collects 2,900.
- The words follow the state: "once it is delivered" before, "Collected on delivery" and "To give back to the buyer" after.
- Arabic is right to left throughout, nothing is cut off at 375 px, and only our own branding shows.
- On a phone the returns filters fill most of the first screen, as on the other lists that share the toolbar.
- On the Arabic order page, a product's name does not line up with its SKU (older than this session). Fixed later in #763.

## Ending a parcel by hand (#747, #763)

`screens/hand-end-*.png`, from browser run 51668208595 (`799e14bd`), Arabic and English, phone and desktop. The test sets
the carrier's answer for these pictures; the rules themselves are proven by the database tests.

- `hint`: what the parcel panel says once the carrier no longer has the parcel.
- `parcel-gone`, `account-deleted`, `login-refused`: the confirmation of "delivered" or "returned" for each reason.
- `delete`: the refusal to delete an account with parcels on the road.

## Not pictured

The Processed tab, a filtered list, the bulk confirmation, the way back from a last page left empty, and "Nothing to
collect" under a void exchange in the orders list. Their behaviour is covered by the browser, integration or unit tests named in the handoff, not by a picture.
