# Evidence for P4.S5 (spam engine, held orders, bans)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P4.S5.sh` (with
`P4.S5-api.sh`, `P4.S5-screens.mjs`, the shared `scripts/evidence/lib/p3-s4-*` and the stub `P3.S4a-siteverify-stub.mjs`);
nothing here is hand-written except the "What was seen" notes. Data is synthetic: the demo seed's businesses and stores
(`demo.localhost` Arabic, `demo2.localhost` English, both of the first business; `second.localhost` French, the second business), one
checkout product in each, made-up buyers (`Sample Buyer`, and "test" with one-digit numbers for the held submits),
fixed synthetic device ids and documentation addresses (RFC 5737).

- Image `cod-platform:local` (tagged `cod-platform:evidence-836636d2`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit `836636d269e3ff37885fa99eb6fea33601596ff1`; the running storefront's
  `NEXT_DEPLOYMENT_ID` is `836636d2`.
- Compose project `cod-evidence`: api, worker, storefront (host port 23001, `APP_ENV=development`). Turnstile is on and
  checked at the local siteverify stub with Cloudflare's published TEST keys. The stores run the default protection level
  (standard). The demo owner holds every permission key, including `orders.spam.view-phone`, so its phones are shown in
  full; the masked form (`0555 •• •• 55`) is covered by the integration tests, since no seeded member holds the spam
  keys without view-phone.

## API transcripts

Store, business and channel ids are placeholders (`<STORE_DEMO>`, …); every assertion ran on the real values. Quote
tokens, Turnstile tokens, session tokens and signatures are `[REDACTED]` or never printed.

| File | Shows |
| --- | --- |
| [`api/storefront-held-submit.md`](api/storefront-held-submit.md) | A clean order placed (201 with its number); an order named `test` with phone `0555555555` held: 201, `track` null |
| [`api/spam-held.md`](api/spam-held.md) | `GET /spam/held` (7 holds: reasons `TEST_ORDER` and `JUNK_PHONE {distinctDigits: 1}`, `expiresAt` = `createdAt` + 30 days, the device block), the device filter, `GET /spam/held/devices`, `GET /spam/summary`, the other business's empty list, a foreign discard 404 |
| [`api/spam-held-actions.md`](api/spam-held-actions.md) | "Not spam" (the order number), discard, discard-and-block of a device, the blocked device's next submit 403 `order.refused` |
| [`api/spam-settings.md`](api/spam-settings.md) | `GET` the defaults, `PUT` strict, read back, an invalid level 400 |
| [`api/spam-lists.md`](api/spam-lists.md) | Never-hold numbers, trusted devices (each lets a `test` order through) and their lists; the other business's list empty |
| [`api/orders-ban-unban.md`](api/orders-ban-unban.md) | `POST /orders/ban` (created, then idempotent), the number refused in two stores of the business (403) and placed in the other business (201), the block list, `POST /orders/unban` and the number placed again |

## Screenshots

`screens/<name>.png`, at most 300 KB each, 18 files, desktop 1280 × 800 and mobile (dashboard 390 × 844, storefront
390 × 812 scale 2, touch), `reducedMotion: reduce`:

- `dash-held-list-{ar,en}-{desktop,mobile}`: the dashboard's held orders, List view (`/cod-orders/spam`);
- `dash-held-devices-{ar,en}-{desktop,mobile}`: the same page, By device;
- `dash-spam-settings-{ar,en}-{desktop,mobile}`: Settings, Spam protection (`/settings/spam`);
- `{ar,en,fr}-received-{desktop,mobile}`: the storefront's success page after a held submit (201, no order number), with the
  new heading (#344), Arabic RTL, English and French.

## Browser assertions in `scripts/evidence/P4.S5-screens.mjs`

- every dashboard shot: dir of the display language (ar rtl, en ltr), no sideways scroll, no framework name, no untranslated id
- every storefront shot: the locale root carries the store language and direction, no third-party name, no sideways scroll
- received: a held submit (201, track null) opens /success with the "received" heading of its language and no order number

