# Evidence for P4.S7 (customers and bans)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P4.S7.sh` (with
`P4.S7-api.sh`, `P4.S7-screens.mjs`, `P4.S6-api.sh`'s order helpers, the shared `scripts/evidence/lib/p3-s4-*` and the stub
`P3.S4a-siteverify-stub.mjs`); nothing here is hand-written except the "What was seen" notes. Data is synthetic: the demo
seed's businesses and stores (`demo.localhost` Arabic and `demo2.localhost` English of the first business, `second.localhost` of the
second), one checkout product in each of the first two, 11 made-up buyers with 27 orders, fixed synthetic
device ids and documentation addresses (RFC 5737). No endpoint ships an order yet, so the Delivered, Returned and Shipped
statuses are set by SQL, each with the `order.status_changed` outbox row the real transition writes;
the customers projection then recounts from the orders as it does in production.

- Image `cod-platform:local` (tagged `cod-platform:evidence-4e3bc2da`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit `4e3bc2da2a46dcc89be9e2b79f8d58cfb0251bf4`; the running storefront's
  `NEXT_DEPLOYMENT_ID` is `4e3bc2da`.
- Compose project `cod-evidence`: api, worker, storefront (host port 23001, `APP_ENV=development`). Turnstile is on and
  checked at the local siteverify stub with Cloudflare's published TEST keys. The stores run the default protection level.

## API transcripts

Ids and channel tokens are placeholders (`<STORE_DEMO>`, `<CUSTOMER_AMINA>`, …); every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [`api/customers-list.md`](api/customers-list.md) | `GET /customers`: all 11 customers with counters and standing; the Repeat view (9); the Returned view with `returnsMin`; a name search; a lower bound above its upper (400) |
| [`api/customers-export.md`](api/customers-export.md) | `GET /customers/export`: the Repeat view as CSV (header and 9 rows), every customer as xlsx (content type and size) |
| [`api/customer-detail.md`](api/customer-detail.md) | `GET /customers/:id`: KPIs, addresses, `mayBlock`, `block` counts (nothing unshipped; 2 cancellable), paged orders; `PATCH` the note and an unknown key (400); the other business's owner on that id (404) and its empty list |
| [`api/customer-block.md`](api/customer-block.md) | `POST /customers/:id/block` without and with `alsoCancelUnshipped` (`{created, cancelled, skipped, failed, remaining}`), blocking again, a bad body (400), a storefront order from the banned number refused (403 `order.refused`, the order count unchanged), the Blocked view, the page after the block, `POST /customers/:id/unblock` and again, a foreign block (404) |
| [`api/customers-masked.md`](api/customers-masked.md) | A member with `orders.customers.view` and no phone permission: masked phones in the list, detail and export, no standing, a phone search refused (403), `mayBlock` false, a block refused (403) |

## Screenshots

`screens/<name>.png`, at most 300 KB each, 28 files, desktop 1280 × 800 and mobile 375 × 812 (touch),
`reducedMotion: reduce`, each `-{ar,en}-{desktop,mobile}`:

- `dash-customers-list`: the All tab with the 11 customers (Customer with phone, Wilaya, Orders, Delivery record, Spent, Last order; cards on a phone);
- `dash-customers-filters`: "More filters" open with "Orders from 2" set, so the list is narrowed and says "1 filter on";
- `dash-customers-blocked`: the Blocked tab (one customer, the Blocked badge);
- `dash-customer-detail`: a repeat customer with a returned order: header actions, the four KPI tiles, the orders, contact, addresses, internal note;
- `dash-customer-block-dialog`: the block dialog for a customer with orders not shipped yet, the refusal sentence, the reason and the ticked cancel box;
- `dash-customer-block-result`: the dialog after confirming: blocked, and how many orders were cancelled;
- `dash-customer-blocked`: the same customer's page after the block (Blocked badge with its reason, the orders now cancelled).

## Browser assertions in `scripts/evidence/P4.S7-screens.mjs`

- after the block: the page shows the Blocked badge with its reason
- block dialog: the refusal sentence from the catalogue and a ticked "also cancel" box
- block result: blocked, and the 2 unshipped orders are counted as cancelled
- blocked tab: lists the blocked customer and not the others
- detail: the KPI tiles show (Spent among them) under the customer name
- every dashboard shot: dir of the display language (ar rtl, en ltr), no sideways scroll, no framework name, no "Page not found", no untranslated id
- filters: "Orders from 2" narrows the list (a one-order customer leaves) and the page says one filter is on
- list: the All tab shows the buyers (11 customers)

## Findings printed by the run (not failures)

- dash-customer-block-dialog-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1)
- dash-customer-block-dialog-ar-mobile: pointer targets under 24px:  (1x1),  (1x1)
- dash-customer-block-dialog-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1)
- dash-customer-block-dialog-en-mobile: pointer targets under 24px:  (1x1),  (1x1)
- dash-customer-block-result-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- dash-customer-block-result-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- dash-customer-blocked-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- dash-customer-blocked-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- dash-customer-detail-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- dash-customer-detail-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- dash-customers-blocked-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-customers-blocked-ar-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1)
- dash-customers-blocked-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-customers-blocked-en-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1)
- dash-customers-filters-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-customers-filters-ar-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1)
- dash-customers-filters-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-customers-filters-en-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1)
- dash-customers-list-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-customers-list-ar-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1)
- dash-customers-list-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-customers-list-en-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1)


## What was seen (§3a.17)

Every one of the 28 PNGs of the last run was opened and read by eye (2026-12-20, stack built from `4e3bc2da`). The run's
"findings" list above holds only the `(1x1)` entries (the visually hidden inputs behind checkboxes) and "Toggle Sidebar
(16x800)", the shell's own sidebar rail, not this plugin.

**Every screen:** own shell only (store name `Demo Store`, "Credits", "CodShop Assistant"; no third-party product or framework
name). Arabic right to left (sidebar on the right, tabs, tables, cards, dialogs mirrored), English left to right. Phones
(`+213…`) read left to right as one run in both languages, under the buyer's name, and never scramble; the Latin names sit
inside Arabic sentences without breaking them. Every label is translated, no raw message id, nothing overflows sideways at
375 px. The "Verify your email" banner is the seeded owner's unverified address. Data: 11 buyers with 25 orders; Amina
(3 orders, 2 delivered, 1 returned, 17,000 DA) is the repeat buyer shown, Karim is blocked from the start, one other buyer
is blocked in each of the four runs through the dialog (so the Blocked tab and the list grow along the run: the desktop
Arabic run sees one blocked customer, the English mobile run four).

| Screen | Seen |
| --- | --- |
| `dash-customers-list-*` | Title, "Export CSV" and "Export Excel", five tabs (All, Repeat, New, Returned an order, Blocked), Search, Store, Order status, Wilaya, Sort by with "Descending", the folded "More filters", then the table: Customer (name, phone beneath, red-tinted "Blocked" pill only on blocked rows), Wilaya, Orders, Delivery record ("N delivered", "M returned" in red only when above zero), Spent ("17,000 DA", Arabic "د.ج 17 000"), Last order. Arabic plurals are right ("طلب واحد", "طلبان", "3 طلبات"). Phone: the same facts as one card per customer with the amount at the card's end. |
| `dash-customers-filters-*` | "More filters" open with "Orders" from 2: Orders, Returns, Spent (DZD) and Last order as pairs of fields, the pair of date fields wrapping inside the card (it overflowed it before the fix below), "1 filter on" with "Clear filters", and the list narrowed (the one-order buyers leave). Phone: each range is two stacked fields. |
| `dash-customers-blocked-*` | The Blocked tab selected, only blocked customers listed, each with its pill. Phone: the strip of tabs scrolls (see the issue below). |
| `dash-customer-detail-*` | The page title is the name, "Back to customers", the phone, "Customer since", then WhatsApp, Call, Create order and More actions; four tiles (Orders 3 "0 in progress", Delivered 2 "of 3 finished (67%)", Returned 1 "Last on …", Spent 17,000 DA "Delivered orders only"); "In progress" (empty sentence) and "All orders" (Order, Date, Items, Total, Status); Contact, Addresses ("Alger · Alger Centre · Home", "3 orders") and the internal note holding the text set through the API. Phone: tiles in two columns, the table fits with the status visible, the sections stacked. |
| `dash-customer-block-dialog-*` | "Block Fares Bouzid?", the refusal sentence "New orders from this number will be refused on all your stores. The 2 orders already placed stay as they are." (Arabic: "سيُرفض أي طلب جديد من هذا الرقم في كل متاجرك. الطلبان المقدَّمان سابقًا يبقيان كما هما."), "Reason" select, the ticked box "Also cancel the 2 orders that haven't shipped yet", and Cancel and "Block customer". RTL mirrors the footer; on a phone the buttons stack with Block first. |
| `dash-customer-block-result-*` | "Fares Bouzid is blocked", "New orders from this number are now refused on all your stores.", "2 orders canceled" (Arabic "أُلغي طلبان") and Close. |
| `dash-customer-blocked-*` | The same customer's page with the "Blocked: Refused delivery more than once" pill (Arabic "محظور: رفض الاستلام أكثر من مرة") under the phone and the cancelled orders ("Canceled", Arabic "ملغى") in the table; the shipped or delivered one untouched. |

**Defects found, and what became of them.**

| Defect (file) | Result |
| --- | --- |
| The customer's name appeared twice on the page (page title and a second `h1` in the header), two `h1` on one page (`dash-customer-detail-*`, first capture) | **Fixed** (`50c127a1`): the header keeps the phone, "customer since" and the Blocked pill. |
| "More filters": the second "Last order" date field ran outside the card at 1280 and 375 px (`dash-customers-filters-en-desktop.png`, `-en-mobile.png`, earlier captures) | **Fixed** (`e12f2b09`, `4bad6d5f`): fields shrink, the date pair wraps. |
| English 375 px: the fifth tab ("Blocked") sat on top of the Search field (`dash-customers-filters-en-mobile.png`, earlier capture) | **Fixed** (`e9e09a86`, `4e3bc2da`): the tabs scroll in their strip and no longer widen the page. |
| 375 px: the orders table on the detail page hid its Status column behind a sideways scroll (`dash-customer-detail-*-mobile.png`, earlier capture) | **Fixed** (`e87ccc0b`, `adccde1f`): the Items column goes on a phone, dates may wrap. |
| Block with "also cancel" left one of two orders uncancelled in the first run | Not a product defect: the evidence had forced Confirmed or Scheduled by SQL, which the real transition refuses (`OrderMoveConflictError`, logged as `customers.block.cancel_failed`, the answer counted it as `failed: 1` and the dialog said so). The seed now forces only Delivered, Returned and Shipped. |

**Left, filed as one issue ([#533](https://github.com/ChematWalid/cod-commerce/issues/533), label `phase-4`):** five filter
controls stack above the first customer on a phone; no scroll hint on the phone's tab strip (the last tab reads "Blocke");
spacing and breadcrumb of the detail header; an English note in the Arabic page starts with its full stop (`dir="auto"`);
the KPI tiles keep "1 in progress" for a few seconds after a block (counters come from the projection) while the table
already shows the orders cancelled; the pale-pink destructive button.

**Not verified:** nothing else in the dashboard was exercised; the Excel export was checked by content type and the zip
signature only (never opened in a spreadsheet); the CSV prefixes phones with an apostrophe (the formula guard), so a
spreadsheet shows them with it; `customers.block.cancel_failed` and the partial-failure wording (`failed`, `remaining`) were
seen only as dialog text in a failed first run, not captured on a screenshot.
