# Evidence for P4.S5 (spam engine, held orders, bans)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P4.S5.sh` (with
`P4.S5-api.sh`, `P4.S5-screens.mjs`, the shared `scripts/evidence/lib/p3-s4-*` and the stub `P3.S4a-siteverify-stub.mjs`);
nothing here is hand-written except the "What was seen" notes. Data is synthetic: the demo seed's businesses and stores
(`demo.localhost` Arabic, `demo2.localhost` English, both of the first business; `second.localhost` French, the second business), one
checkout product in each, made-up buyers (`Sample Buyer`, and "test" with one-digit numbers for the held submits),
fixed synthetic device ids and documentation addresses (RFC 5737).

- Image `cod-platform:local` (tagged `cod-platform:evidence-f8bcfa6c`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit `f8bcfa6c7cd13cf992667fa3453769adeced57b6`; the running storefront's
  `NEXT_DEPLOYMENT_ID` is `f8bcfa6c`.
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

## What was seen (§3a.17)

Every PNG of the re-capture was opened and read by eye (2026-12-04, all 18, after the UI fixes of `f8bcfa6c`; the stack ran
that commit, whose dashboard is the one merged into `phase/P4`).

**Fixed since the first capture (checked in the new shots):** the store filter reads "All stores" / "كل المتاجر" (not `all`);
phones and device keys in the settings lists read left to right (`+213666666666`, `Device 00000000`, Arabic
"الجهاز 00000000"); the Arabic By device "Last order" reads `آخر طلب: test · 2026/12/04، 6:13 م` without interleaving; "Spam
protection settings" sits beside the List / By device tabs, so the List view shows it on mobile too (en and ar); the junk-phone
chip uses a plural ("1 different digit", Arabic "رقم واحد مختلف"); the settings copy says orders from trusted devices and
never-hold numbers "skip the spam checks"; `dash-held-devices-en-desktop` is no longer clipped (the whole page shows).

**Defects still visible:**

1. **The storefront "received" page still shows the amount and "We will call you soon to confirm the delivery"** (all three
   stores) for an order that is held: the heading is the new one, the body reads like a confirmed order. Product-owner call,
   unchanged by this fix.
2. **The settings card titled "Numbers we never hold" (ar "أرقام لا نوقفها أبدًا") now contradicts its own text** ("skip the
   spam checks": rate limits and Turnstile still apply and a block wins). Title only; not changed here.
3. **Mobile By device cards: "Wilayas: 1" wraps to a line of its own** (en and ar), since the facts line is one long sentence.
4. **Gap, not a defect: no masked-phone shot.** The demo owner holds `orders.spam.view-phone`, so every phone is shown in
   full; masking is covered by the integration tests only.
5. Device labels read `Device 00000000` because the synthetic ids all begin with zeros; real keys differ. Not a defect.

**Every dashboard screen:** own shell only (the store name `Demo Store`, "Credits" and "CodShop Assistant" in the header; no
third-party product or framework name; the licence notice is outside these shots); the "Verify your email" banner is the seeded
owner's unverified address. Arabic right to left (sidebar on the right, tabs, table columns and buttons mirrored, phones left to
right), English left to right; every label translated; nothing overflows at 390 px.

**`dash-held-list`:** 7 rows (5 of "Demo Store", 2 of "Demo Store 2"), each `test`, `+213555555555` or `+213666666666`, the chips
"Looks like a test order" / "Unlikely phone number: 1 different digit" (Arabic "يبدو طلبًا تجريبيًا" / "رقم هاتف غير مرجّح: رقم
واحد مختلف"), "Wilaya 16", the date, and "Not spam" and "Discard" on every row. Desktop is a table with "Discard all" in the title
row and the settings button right of the tabs; mobile is cards with the same two buttons. The store filter and the buyer search
sit above the list.

**`dash-held-devices`:** 6 device cards ("Linux · Chrome · Computer", "Android · Chrome · Phone") with held count, orders in 24 h, numbers
and wilayas, the last order with its date, "Show orders" and "Discard N and block device" (the Android device with 2 holds says
"Discard 2"). Two columns on desktop, one on mobile; the settings button is beside the tabs.

**`dash-spam-settings`:** the protection level radio (Standard selected, recommended), the daily summary switch and "Send at 08:00 PM"
with a disabled Save, the trusted device card, the never-hold number (`+213666666666`) with its add field and Remove, and the
blocked device ("Fake orders · Dec 4, 2026") with Unblock. In Arabic the summary switch is mirrored (dark track, knob at the line end).

**`{ar,en,fr}-received`:** the store's own header, announcement bar and footer; the heading "شكرًا لك، لقد استلمنا طلبك" /
"Thank you, we have received your order" / "Merci, nous avons bien reçu votre commande", no order number. Arabic is right to
left, English and French left to right; French header links wrap under the store name at mobile width (fine).
