# Evidence for P3.S4a (order intake core: order endpoint, Turnstile, holds, the codOrders list, the live checkout submit)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P3.S4a.sh` (with
`P3.S4a-api.sh`, `P3.S4a-screens.mjs` and the stub `P3.S4a-siteverify-stub.mjs`); nothing here is hand-written
except the "What was seen" notes. Data is synthetic: the demo seed's businesses and stores (`demo.localhost` Arabic,
`demo2.localhost` English, `second.localhost` French), one checkout product with two sizes in each of the first two
(`قميص كتان للدفع عند الاستلام`, `Linen shirt for cash on delivery`) and a made-up buyer (`Test Buyer`, `0555123456`).

- Image `cod-platform:local` (tagged `cod-platform:evidence-3880e1b6`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit `3880e1b601c0841082c2b090fd781415c42aad65`; the running storefront's
  `NEXT_DEPLOYMENT_ID` is `3880e1b6`.
- Compose project `cod-evidence`: api, worker, storefront (host port 23001, `APP_ENV=development`). The
  storefront relays orders to the api's intake: there is no mock (D3425).
- Turnstile is on (`TURNSTILE_ENABLED=true`). The api checks tokens at a local stub of siteverify
  (`P3.S4a-siteverify-stub.mjs`, `TURNSTILE_SITEVERIFY_URL`), because Cloudflare's published test secret reports
  hostname example.com and no action, which the intake's hostname, action and store check refuses (ADR 0012 amendment,
  D3431). The stub answers like a genuine token of the challenge page (`challenge.localhost`, `cod_submit`, the store as
  `cdata`). The storefront frames its challenge page and renders Cloudflare's always-passing TEST site key; both keys are
  the published ones of `.env.example`.

## API transcripts

Store, business and channel ids are placeholders (`<STORE_DEMO>`, …); every assertion ran on the real values. Signed
calls show the signature headers redacted, every `quoteToken` is `[REDACTED]`, and no Turnstile token is printed. The
order endpoint is reached directly and signed (as the storefront does), and through the storefront's same-origin relay.

| File | Shows |
| --- | --- |
| [`api/store-orders.md`](api/store-orders.md) | `POST /store/orders` signed: 201 with the pending order and its number; the same token and device again answers the same 201; the same token from another device 409 `QUOTE_USED`; a draft that differs from its token's cart 409 `QUOTE_MISMATCH` with a fresh quote; the sixth submit of one device within the bucket's window held (201, `track: null`, no number); `{}` 400; unsigned 404 |
| [`api/storefront-relay-orders.md`](api/storefront-relay-orders.md) | The relay on `demo.localhost`: an order with a Turnstile token the stub passes 201 with a number; a token the stub refuses held (201, no number); no token accepted (signal `TURNSTILE_MISSING`); the cart-quote bucket's 429 with its `Retry-After`, empty body, through the relay |
| [`api/admin-cod-orders.md`](api/admin-cod-orders.md) | The Admin API `codOrders` page of the Arabic store (newest first, the signals of each order, a keyset cursor to the second page, the status filter), and the other business's owner reading the same query: none of it |
| [`api/siteverify-stub.md`](api/siteverify-stub.md) | What the stub answers (a success carrying the store as `cdata`, a refusal, a token used twice) and what it recorded of the api's checks (token and secret lengths only) |

## Screenshots

`screens/<store>-<screen>-<viewport>.png`: stores `ar` (`demo.localhost`, RTL) and `en` (`demo2.localhost`); desktop 1280 × 800 and
mobile 375 × 812 (scale 2, touch); viewport shots with `reducedMotion: reduce`. Screens: `checkout-submit` (the filled
checkout with the confirm button), `turnstile-frame` (the same page scrolled to the framed challenge), `challenge-page`
(the challenge host's own page, bound to the store), `throttled` (the relay's 429 with a `Retry-After` of 30 seconds,
read by the form; the order route is intercepted in the browser, as the api never answers 429 on intake, D3410) and
`success` (after a real submit through the relay, the api and the stub: the order number and the amount to pay). 20
files, each at most 300 KB.

## Browser assertions in `scripts/evidence/P3.S4a-screens.mjs`

- a page kept a request open past 10 s; the shot was taken anyway
- challenge page: a parent that is no store, or no origin, renders no widget
- challenge page: a store parent renders Cloudflare's widget
- checkout: the framed challenge page is the challenge host's, is told its store page as the parent, carries the localized "security check" title and stays inside the viewport width
- every screen: <html> lang/dir of the store (ar rtl, en ltr), no raw message key or snowflake id, no third-party product or framework name, no sideways scroll
- form: Algiers lists a commune labelled with the localized "desk available" ((desk available))
- form: Algiers lists a commune labelled with the localized "desk available" ((مكتب متوفر))
- submit: each of the two submits (the throttled one and the placed one) carried a Turnstile token of its own; the second opened /success with an order number and emptied the cart
- throttled: a relayed 429 with Retry-After 30 shows the localized notice naming the wait and keeps the buyer on the form

## What was seen (§3a.17)

Every PNG of the run was opened and read by eye (2026-11-29, all 20). The checks below are the eye's; the script's own
assertions are listed above.

**Right on every screen:** the store's own name only (`Demo Store`, `Demo Store 2`; no third-party product or framework
name in the store's own chrome); Arabic right to left with the labels, radios, amounts and the framed widget aligned to
the right edge, English left to right; every label translated (the 429 notice reads "محاولات كثيرة. يرجى الانتظار 30 ثانية
ثم المحاولة مجددًا." and "Too many tries. Please wait 30 s and try again.", the frame's title is "التحقق الأمني" / "Security
check"); nothing overflows on a 375 px phone; amounts in the store's format (`3.700 د.ج`, `3,700 DA`). The checkout shows
the delivery radios with their live prices (500 and 400), the summary (3.200 + 500 = 3.700) and the confirm button under
the framed widget. `/success` shows "Thank you, your order is placed", the order number (`#00000009` to `#00000012`, one
per submit of the run, gapless from `#00000001` in the API transcripts) and "To pay on delivery: 3,700 DA".

**The Turnstile frame:** Cloudflare's own widget, with the always-passing TEST site key. It reads "Success!" once its token
has reached the page and "Verifying…" for the moment after a token was spent (the 429 shots); Cloudflare's red banner
"For testing only. If seen, report to site owner" is the test key's and goes with a real key. "Cloudflare" and "Privacy •
Help" belong to the widget, not to the store's chrome (Turnstile's terms).

**Found while looking (product; not fixed here, for the session or the next one to fix or file):**

- **Arabic order number reads backwards at its `#`:** on `/success` in Arabic the line is "رقم الطلب: 00000010#"; the `#`
  lands after the digits (a neutral character at the end of an RTL run). The number needs bidi isolation (`<bdi>` or an
  LRM around `{number}` in `success.orderNumber`). English is right ("Order number: #00000012").
- **The framed challenge is unstyled and lazy:** the iframe has no CSS (`.turnstile-frame` exists nowhere), so it is the
  browser default 300 × 150 box with a grey border: about 90 px of blank under the 65 px widget, at the line start
  (right in Arabic), not the column's width on a phone. Cloudflare renders the widget (and issues its token) only once the
  frame is in view; the frame sits below the summary, so at 1280 × 720 a buyer who fills the form and presses confirm
  without scrolling to it gets no token within `TURNSTILE_WAIT_MS` (4 s) and the order is recorded as `TURNSTILE_MISSING`
  (D3413). The script scrolls to the frame first, as a buyer who reaches the button on a phone would.
- **`/challenge` logs a prerender error at boot:** the storefront container logs "Route "/challenge": Next.js encountered
  the unstable value `Date.now()` while prerendering" (a store resolver cache read, `resolveByHost`), twice at start. The
  page itself renders and works. A parent that is no store answers HTTP 200 with the not-found body (the page streams),
  not 404; no widget renders for it.
- **Behind the relay the quote bucket needs the edge header:** without `STOREFRONT_TRUST_EDGE_IP=true` and a
  `CF-Connecting-IP`, 400 relayed cart quotes from one address all answered 200 (the api then keys the call by signer, not
  by address, D3213); with them, the 132nd answered 429 with `Retry-After`. This stack sets the first and the transcript
  sends the second, as the edge would.
- Carried from P3.S3: on a 375 px phone the summary line wraps its price ("3,200 / DA") beside the long product name.
