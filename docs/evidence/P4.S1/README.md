# Evidence for P4.S1 (order states: custom statuses, cancel reasons, order actions, timeline and comments, duplicate)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P4.S1.sh` (with
`P4.S1-api.sh`, `P4.S1-screens.mjs` and the shared `scripts/evidence/lib/p3-s4-*`); nothing here is hand-written
except the "What was seen" notes. Data is synthetic: the demo seed's two businesses (the Arabic store `demo.localhost` is the
first business's, `second.localhost` the second's), one checkout product (`قميص كتان للدفع عند الاستلام`), a made-up buyer
(`Test Buyer`, `0555123456`) and eight pending orders of the first store placed through the api's signed intake.

- Image `cod-platform:local` (tagged `cod-platform:evidence-c3a41493`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit `c3a414938aae4a9219d6c61b88ffcaa6fe4deaf6`; the running storefront's
  `NEXT_DEPLOYMENT_ID` is `c3a41493`.
- Compose project `cod-evidence`: api, worker, storefront (`APP_ENV=development`).

## API transcripts

Every call is the business owner's Admin session (`Authorization: Bearer`, redacted) with the store's channel token
(`vendure-token`, redacted). Store, business and channel ids are placeholders; every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [`api/cancel-reasons.md`](api/cancel-reasons.md) | `GET` empty, `POST /suggested` (seven rows, asked twice), `POST` a reason, the duplicate name 409, `PATCH`, the empty `PATCH` 400, `DELETE` (archive), the list with order counts |
| [`api/order-settings.md`](api/order-settings.md) | `GET` the defaults, `PUT` off the contract 400 (the writes are in `custom-status.md`) |
| [`api/custom-status.md`](api/custom-status.md) | `GET` empty, `POST` an order status and a Tracking label, duplicate 409, an API status name 400, `PATCH`, the list; then `PUT /order-settings` with both switches on |
| [`api/order-actions.md`](api/order-actions.md) | `confirm` and its second call, an unknown id 404, `cancel` with the policy on (reason required 422, note required 422, the reason and note 200), the restore, the policy off (a cancel with nothing 200), `PATCH` with a custom status by name and a label name refused, `schedule` (past 400, tomorrow 200), `trust-device` twice, `mark-spam` (pending 200, confirmed 409) |
| [`api/order-timeline-comments.md`](api/order-timeline-comments.md) | The timeline, the comments list, add (201), empty body 400, list, delete (204), delete again 404 |
| [`api/order-duplicate.md`](api/order-duplicate.md) | `duplicate-prefill`, `duplicate` (201, a new pending order), a priced line refused 400, `pre-confirm` |
| [`api/order-isolation.md`](api/order-isolation.md) | The second business's owner: confirm, timeline and a reason edit of the first business's ids all 404, their own lists empty |

## Screenshots

`screens/statuses-<state>-<language>-<viewport>.png`: Settings → Status customization (`/dashboard/stores/active/settings/statuses`)
of the first business's owner; `ar` is RTL, `en` LTR; desktop 1280 × 800 and mobile 375 × 812 (scale 2, touch, shot at CSS
pixels); `reducedMotion: reduce`. States: `empty` (no custom status, no cancel reason: the two empty states, whole page),
`filled` (after "Use suggested reasons" and two custom statuses, an order status and a Tracking label, both switches on, whole
page) and `dialog` (the create-status dialog with a name typed, viewport). 12 files, each at most 300 KB.

## Browser assertions in `scripts/evidence/P4.S1-screens.mjs`

- empty: the statuses and reasons empty states are shown, with no row
- filled: 2 status rows, 8 reason rows (7 suggested and one archived), both switches on

## What was seen (§3a.17)

Captured at c3a41493 (before the merge with P4.S5; no UI change since). Every one of the 12 PNGs was opened and read by
eye (2026-12-04) and checked against `DESIGN.md`. The script's own assertions are listed above; these are the eye's.

**Every screen:** own branding only (`CodShop Assistant`, `Credits`, `Demo Store` in the shell; no third-party product or
framework name in the page). Arabic runs right to left (title, section headings, switches, table columns, row menus and
the sidebar all mirrored, the table's name column on the right, the nav on the right), English left to right. Labels and
buttons are translated; no message key shows. Nothing overflows sideways at 375 px. Primary actions are the dark button
(rounded rectangle, not the pill DESIGN.md names for storefront buttons; the dashboard shell's own shape), one per section; controls keep a 44 px row. The "Verify your email" banner above the page is the shell's, not this
page's.

**`statuses-empty-*`:** two dashed empty states, each with one sentence and its action: "Create your first custom status"
with "Add custom status", and "No cancel reasons yet" with "Use suggested reasons" (secondary) beside "Add reason"
(primary). Both switches ("Use label statuses", "Require a reason when cancelling") sit above their empty state, off
(grey track). Arabic: "أنشئ أول حالة مخصصة" / "لا توجد أسباب إلغاء بعد", the off switch with its knob at the start (right).
On the phone the two actions of the reasons state wrap to two lines, secondary above primary, both full tap size.

**`statuses-filled-*`:** both switches on (dark track). Custom statuses: "No answer twice" (description line, Amber,
Order status) and "Fragile" (Orange, Tracking label), each with its Active switch and an Edit link. Cancel reasons: the seven
suggested reasons with a colour dot plus its name (colour is never the only signal), "No note" or "Asks for a note"
(the last one, grey), the order count 0, Edit and a ⋮ menu; the temporary reason "Wrong address" shows an "Archived"
badge with no actions, as an archived row should. Arabic mirrors the whole table (column headings "الاسم، اللون، النوع،
مفعّلة"). On the phone the table folds each row into a name with its colour, note and count on a second line, the Edit link
and the ⋮ menu at the end; Arabic phone likewise, mirrored.

**`statuses-dialog-*`:** "New custom status" with the name typed, a description box, the nine colours as a 3-column radio
grid on desktop and 2 columns on the phone (swatch plus name), the two types with their hint lines, Cancel and Save.
Grey is selected, Order status is selected, the focus ring on the name field is the brand green. Arabic: title, labels,
radio grid, radio dots and buttons mirrored (Save at the start). The dialog is opaque in the final shots; the first run
showed the page through it on a phone, which was the fade-in caught mid-way (the script now waits for it), not a defect
of the dialog.

**Found while looking (product; not fixed here):**

- **Swatches of two colours are weak:** "Pink" is a very pale pink dot, hard to see on the white dialog and rows (the name
  is always written beside it, so nothing is lost, but the dot adds no information), and "Orange" renders as a salmon
  close to Red's hue next to the deep crimson of "Red". Worth a look at the swatch values (`COLOR_SWATCH_CLASSES`).
- **Seed and test data show their own language:** the seven suggested reasons are Arabic text in the English screens (seed
  data, as designed: data, not UI strings), and "No answer twice"/"Fragile" are English in the Arabic screens (typed by the
  script). Neither is an untranslated UI string.
- **Not exercised by these shots:** the muted look of an inactive status (all rows are active here) and the open ⋮ menu
  with Archive (not opened); both belong to the polish of 044cc13f; neither was checked by eye here.
