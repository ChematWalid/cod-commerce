# Evidence for P3.S4b (Shop throttles, abandoned checkouts, visitor tracking, the degraded-mode intake spool)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P3.S4b.sh` (with
`P3.S4b-api.sh`, `P3.S4b-spool.sh`, `P3.S4b-screens.mjs`, the shared `scripts/evidence/lib/p3-s4-*` and the stub
`P3.S4a-siteverify-stub.mjs`); nothing here is hand-written except the "What was seen" notes. Data is synthetic: the
demo seed's businesses and stores (`demo.localhost` Arabic, `demo2.localhost` English, `second.localhost` French), one checkout
product in each of the first two (`قميص كتان للدفع عند الاستلام`, `Linen shirt for cash on delivery`), a made-up buyer (`Test Buyer`,
`0555123456`), made-up Shop accounts and documentation addresses (RFC 5737).

- Image `cod-platform:local` (tagged `cod-platform:evidence-f46acbab`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit `f46acbab37348e4c48131bb0f007edc6cf216dff`; the running storefront's
  `NEXT_DEPLOYMENT_ID` is `f46acbab`.
- Compose project `cod-evidence`: api, worker, storefront (host port 23001, `APP_ENV=development`). Turnstile is on and
  checked at the local siteverify stub with Cloudflare's published TEST keys (D3431, as in P3.S4a). The worker was pointed at the node's OpenTelemetry Collector (ops profile, debug exporter at `detailed`), but the collector printed no `intake_spool_length` of 6 0 within the wait, so `api/store-orders-spool.md` says so instead of showing the gauge.
- The spool's outage: a full stop of Postgres fails the store guard first (D3490), so the 202 path is reached with a trigger
  added to this throwaway database that fails every `cod_order` insert with SQLSTATE 57P01 (what an operator shutdown
  sends), removed to bring Postgres back; the full outage is pgbouncer stopped. The application has no fault switch.

## API transcripts

Store, business and channel ids are placeholders (`<STORE_DEMO>`, …); every assertion ran on the real values. Signed
calls show the signature headers redacted; quote tokens, Turnstile tokens and passwords are `[REDACTED]` or never
printed.

| File | Shows |
| --- | --- |
| [`api/shop-throttles.md`](api/shop-throttles.md) | Shop `resetPassword` with an unknown token answered, then call 62 from one address `RATE_LIMITED` with `Retry-After` (`token-redeem-ip`), another address answered; the Shop `login` of one account from one address refused after 10 failures with `Retry-After` and no session, another account from that address checked as usual |
| [`api/storefront-relay-abandoned.md`](api/storefront-relay-abandoned.md) | The relay on `demo.localhost`: an abandoned checkout 200 `{status:'abandoned'}`, the same device and phone again (the upsert) 200, a body off the contract 400 |
| [`api/admin-abandoned-checkouts.md`](api/admin-abandoned-checkouts.md) | The Admin page: one row with the edited name; the other business sees nothing; a foreign `storeId` `FORBIDDEN`; after the buyer's order #00000001 from the same device and phone the row is converted and left out |
| [`api/storefront-relay-visitors.md`](api/storefront-relay-visitors.md) | A page view 204, a beacon 204, the beacon 7 of one device 429 with `Retry-After`, a page view without its path 400 |
| [`api/admin-live-snapshot.md`](api/admin-live-snapshot.md) | `liveSnapshot` of the Arabic store (2 devices), of every viewable store, a foreign `storeId` `FORBIDDEN`, the other business 0 |
| [`api/store-orders-spool.md`](api/store-orders-spool.md) | `POST /store/orders` signed and through the relay 202 `{status:'received'}` while `cod_order` inserts fail with 57P01; `XLEN` of the spool (6 entries with the received screens); the gauge (when the collector printed it; not this run); the spool drained 21s after Postgres came back and `codOrders` listing each replayed order once; an empty 503 with pgbouncer stopped |

## Screenshots

`screens/<store>-<screen>-<viewport>.png`: stores `ar` (`demo.localhost`, RTL) and `en` (`demo2.localhost`); desktop 1280 × 800 and
mobile 375 × 812 (scale 2, touch); viewport shots with `reducedMotion: reduce`. Screens: `checkout-filled` (the form
filled, after its abandoned checkout was sent and answered), `success` (a placed order: the number, isolated left to
right; these replace the P3.S4a `ar-success-*` shots, taken before the isolate, in which the `#` sat after the digits)
and `received` (a submit spooled while Postgres was away: received, confirmation follows). 12 files, each at most
300 KB.

## Browser assertions in `scripts/evidence/P3.S4b-screens.mjs`

- checkout: once name, phone, wilaya and commune were filled the form sent one abandoned checkout (buyer and items, no total) and the relay answered 200
- every screen: <html> lang/dir of the store (ar rtl, en ltr), no raw message key or snowflake id, no third-party product or framework name, no sideways scroll
- received: a spooled submit (202) opens /success with the localized "received, confirmation follows" and no number
- success: a placed order (201) shows its number as "#" and eight digits inside a left-to-right isolate

## What was seen (§3a.17)

Every PNG of the run was opened and read by eye (2026-11-29, all 12). The checks below are the eye's; the script's own
assertions are listed above.

**Every screen:** the store's own name only (`Demo Store`, `Demo Store 2`, in the header and the footer; no third-party
product or framework name anywhere); Arabic right to left (labels, fields, radios, the summary and the header's links
mirrored, the store name on the right), English left to right; every label translated, no message key; nothing
overflows at 375 px; amounts in the store's format (`3.700 د.ج`, `3,700 DA`).

**`checkout-filled`:** framed from the top of the form: name `Test Buyer`, phone `0555123456` (left to right inside the
Arabic field, as a phone should), wilaya `16 - الجزائر` / `16 - Alger`, commune `الجزائر الوسطى (مكتب متوفر)` /
`Alger Centre (desk available)`, home delivery 500 and desk 400 with home selected, the address, the discount field
with its Apply button, and the summary (3.200 + 500 = 3.700). The Turnstile frame and the confirm button sit below
the fold of these shots. On desktop the form is the one column at the line start, the rest of the width empty (the
P3.S3 checkout layout).

**`success`:** Arabic "رقم الطلب: #00000002" (desktop) and "#00000003" (mobile): the `#` now stands before the digits,
read right to left as "order number: #00000002". The P3.S4a `ar-success-*` shots ("00000010#") are superseded by
these. English "Order number: #00000004" / "#00000005". Both show "To pay on delivery" with 3,700 and the "we will call
you" line.

**`received`:** the spooled submit's page shows "لقد استلمنا طلبك. سيصلك تأكيده قريبًا." / "We have received your
order. Its confirmation will follow shortly.", no order number and no amount.

**Found while looking (product; not fixed here, for the session or the next one to fix or file):**

- **The received page's heading says the order is placed:** above the "received, confirmation follows" line the
  heading stays "شكرًا لك، تم تسجيل طلبك" / "Thank you, your order is placed", although a spooled submit has no order
  yet (it is placed by the replay, or held). The heading should follow the state (`success.title` for placed only).
- **The gauge is "not captured" because of this script, not the product:** the collector's debug exporter prints a
  gauge as a double (`Value: 6.000000`, as in `docs/evidence/P3.S5a/otel/metrics-dump.md`), and this run's script
  compared that text with `6` and `0`, so it never matched; the script now compares numbers (fixed after the run, not
  re-run). The code path is in place: the worker registers `PlatformMetricsPlugin` (when OTLP is on) and order intake,
  whose `INTAKE_SPOOL_PROVIDERS` provide `INTAKE_SPOOL_LENGTH_SOURCE`; the gauge is also covered by
  `plugins/platform-metrics/tests/unit/platform-gauges.service.test.ts`.
- Carried from P3.S3: on a 375 px phone the English summary line wraps its price ("3,200 / DA") beside the long
  product name.
