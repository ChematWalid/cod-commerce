# Evidence for P4.S4 (assignment and order distribution)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P4.S4.sh` (with
`P4.S4-api.sh`, `P4.S4-screens.mjs` and the shared `scripts/evidence/lib/`); nothing here is hand-written except the
"What was seen" notes. Data is synthetic: the demo seed's two businesses (`demo.localhost` Arabic and `demo2.localhost` English of
the first, `second.localhost` of the second), two checkout products in the first store and one in the English store, made-up
buyers on documentation addresses (RFC 5737), and three members who receive orders: the owner (no limit), Karim (an orders
editor who sees the first store only, limit 3, later set to what he holds) and the orders clerk (paused).

- Image `cod-platform:local` (tagged `cod-platform:evidence-bdc96a85`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit `bdc96a850867934de0e888a950e24487bb79247f`; the running storefront's
  `NEXT_DEPLOYMENT_ID` is `bdc96a85`.
- Compose project `cod-evidence`: api, worker, storefront, mailpit (the invitation mail only). The orders go through the api's
  signed intake; the worker assigns them from the outbox. The reclaim is the worker's scheduled task
  `distribution-reclaim`, run on demand by platform staff; the clock is moved by SQL (an order's `assignedAt` three days
  back), because no endpoint can age an order.

## API transcripts

Every call is a business owner's Admin session (`Authorization: Bearer`, redacted) with the store's channel token
(`vendure-token`, redacted), except Karim's (his own session) and the platform staff's task run. Store, business, order,
member and rule ids are placeholders (`<STORE_DEMO>`, `<ORDER_O1>`, `<RULE_BIG>`, …); every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [`api/assignment-settings.md`](api/assignment-settings.md) | `GET` the defaults, `PUT` (evenly, two hand-overs, Sunday in two ranges), read back, 422 `invalid-input` and `reclaim-exceeds-week`, Karim's 403 |
| [`api/assignment-rules.md`](api/assignment-rules.md) | list (empty), three rules created (201), a foreign store and a foreign target (422), no condition (422), update, reorder, a reorder with a missing id (422), delete (204) and again (404), the final list |
| [`api/assignment-summary.md`](api/assignment-summary.md) | the members with load and state, `unassignedOpen`, `flagged`, before and after the reclaim; Karim's 403 |
| [`api/assignee.md`](api/assignee.md) | `POST /orders/assignee`: one order to a paused member, unchanged, a bulk with mixed outcomes (assigned, refused, not-found, unchanged), take back (`null`), 422 for another business's member, a repeated id and no order, Karim's 403 |
| [`api/assignment-detail.md`](api/assignment-detail.md) | `GET /orders/:id/detail`'s `assignment` block for an order a rule, a product manager and a hand assigned, and one taken back; Karim sees no `assign` action |
| [`api/assignment-reclaim.md`](api/assignment-reclaim.md) | the task `distribution-reclaim` run twice: moved to the owner (one hop), then back to Karim and flagged (two hops) |
| [`api/assignment-isolation.md`](api/assignment-isolation.md) | the second business's owner: its own defaults, no rules, its own members; the first business's order `not-found`, its member and rules refused |

## Screenshots

`screens/<name>-<language>-<viewport>.png`, at most 300 KB each, 24 files, desktop 1280 × 800 and mobile
375 × 812 (touch), `reducedMotion: reduce`, each `-{ar,en}-{desktop,mobile}`:

- `dist-default`: Team, Order distribution, as a business that never saved a setting sees it (mode Nobody, no exception);
- `dist-page`: the same page configured (evenly, reclaim, working hours), two exceptions (one switched off), the members' loads (a paused one, a full one);
- `dist-rule-dialog`: an exception opened for edit;
- `bulk-assign`: the orders list with three orders ticked and the Assign dialog on the member list;
- `bulk-assign-result`: the same dialog after the hand-over, counted by outcome;
- `order-assignment`: the Assignment panel of the reclaimed order (assignee, how, hand-overs, the flag, the history).

The 403 and 409 states of the page are not reachable from a signed-in owner without a second account in the browser; their
answers are in the transcripts (`assignment-settings.md`, `assignee.md`, `assignment-summary.md`).

## Browser assertions in `scripts/evidence/P4.S4-screens.mjs`

- bulk-assign-result: the answer counted by outcome, with the hint for an order that was refused
- bulk-assign: three orders ticked, the picker lists the members with their load and their paused or full state
- dist-default: mode Nobody, no exception (New exception offered), the three members with their loads
- dist-page: evenly, reclaim and working hours saved, two exceptions (one switched off), loads with a paused and a full member
- dist-rule-dialog: an exception opened for edit with its name, switch, conditions and targets
- every shot: dir of the display language (ar rtl, en ltr), no sideways scroll, no third-party name, no untranslated id, no raw id
- order-assignment: the Assignment panel of a reclaimed order: assignee, how, hand-overs, the flag, the history

## Findings printed by the run (not failures)

- bulk-assign-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800), تحديد كل الطلبات في هذه الصفحة (16x16), تحديد الطلب #00000007 (16x16), تحديد الطلب #00000006 (16x16), تحديد الطلب #00000005 (16x16), تحديد الطلب #00000004 (16x16), تحديد الطلب #00000003 (16x16), تحديد الطلب #00000002 (16x16), تحديد الطلب #00000001 (16x16),  (16x16),  (16x16),  (16x16),  (16x16)
- bulk-assign-ar-mobile: pointer targets under 24px: تحديد الطلب #00000007 (16x16), تحديد الطلب #00000006 (16x16), تحديد الطلب #00000005 (16x16), تحديد الطلب #00000004 (16x16), تحديد الطلب #00000003 (16x16), تحديد الطلب #00000002 (16x16), تحديد الطلب #00000001 (16x16),  (16x16),  (16x16),  (16x16),  (16x16)
- bulk-assign-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800), Select all orders on this page (16x16), Select order #00000007 (16x16), Select order #00000006 (16x16), Select order #00000005 (16x16), Select order #00000004 (16x16), Select order #00000003 (16x16), Select order #00000002 (16x16), Select order #00000001 (16x16),  (16x16),  (16x16),  (16x16),  (16x16)
- bulk-assign-en-mobile: pointer targets under 24px: Select order #00000007 (16x16), Select order #00000006 (16x16), Select order #00000005 (16x16), Select order #00000004 (16x16), Select order #00000003 (16x16), Select order #00000002 (16x16), Select order #00000001 (16x16),  (16x16),  (16x16),  (16x16),  (16x16)
- bulk-assign-result-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800), تحديد كل الطلبات في هذه الصفحة (16x16), تحديد الطلب #00000007 (16x16), تحديد الطلب #00000006 (16x16), تحديد الطلب #00000005 (16x16), تحديد الطلب #00000004 (16x16), تحديد الطلب #00000003 (16x16), تحديد الطلب #00000002 (16x16), تحديد الطلب #00000001 (16x16)
- bulk-assign-result-ar-mobile: pointer targets under 24px: تحديد الطلب #00000007 (16x16), تحديد الطلب #00000006 (16x16), تحديد الطلب #00000005 (16x16), تحديد الطلب #00000004 (16x16), تحديد الطلب #00000003 (16x16), تحديد الطلب #00000002 (16x16), تحديد الطلب #00000001 (16x16)
- bulk-assign-result-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800), Select all orders on this page (16x16), Select order #00000007 (16x16), Select order #00000006 (16x16), Select order #00000005 (16x16), Select order #00000004 (16x16), Select order #00000003 (16x16), Select order #00000002 (16x16), Select order #00000001 (16x16)
- bulk-assign-result-en-mobile: pointer targets under 24px: Select order #00000007 (16x16), Select order #00000006 (16x16), Select order #00000005 (16x16), Select order #00000004 (16x16), Select order #00000003 (16x16), Select order #00000002 (16x16), Select order #00000001 (16x16)
- dist-default-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- dist-default-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- dist-page-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- dist-page-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- dist-rule-dialog-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- dist-rule-dialog-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- order-assignment-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800)
- order-assignment-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800)

## What was seen

Every PNG was opened and looked at (CLAUDE.md §3a.17) after the re-run at commit `bdc96a85` (visual fixes of the first run's defects). No third-party product name or logo is on any screen apart from the dashboard's own licence footer area, which none of the shots reaches; the header shows "CodShop Assistant" and "Credits", our own. The yellow "Verify your email" bar on every dashboard shot is the demo owner's unverified account, not this session's UI.

### Team, Order distribution (`dist-default-*`, `dist-page-*`)
- Default (mode Nobody, reclaim off, Saturday to Thursday 09:00 to 18:00, "No exceptions yet"): all strings are translated in Arabic and English, no raw ids. Arabic is mirrored: sidebar on the right, radios and switches on the right, the table of loads reads right to left, and "0 / 3" and "4 / 4" stay left to right.
- Configured (evenly, 60 minutes, two hand-overs, Sunday in two ranges with Remove, two exceptions with one switched off, loads: Karim "At the limit" 4 / 4, Demo Owner 3 "Can take orders", Orders Member "Paused"; unassigned 1, flagged for a manager 1): correct in both languages and both widths. On phones the exceptions and the loads become cards, with no sideways scroll.
- Exception names are the merchant's own English text, shown inside Arabic pages as typed.
- Empty state (no exception) and the populated state are both shown; the loading and error states are not reachable in a screenshot run.

### Exception dialog (`dist-rule-dialog-*`)
- Opens on "Big orders to Karim" with its name, switch, 2 stores, the 69 wilayas, 3 sources, "Order total above 6000" and the members with their state badges; correct in RTL (switch left, checkboxes right).

### Bulk Assign (`bulk-assign-*`, `bulk-assign-result-*`)
- The picker lists Unassign, Demo Owner (3), Orders Member (Paused, with its hint) and Karim Haddad (At limit 4 / 4, with its hint); the Assign button is disabled until a member is chosen. The answer is counted by outcome ("Assigned 2, Already with them 1") with numbers on the far side of each label. Arabic reads correctly.
- Dialog sits over the blurred orders list; the three newest rows are ticked.

### Order page, Assignment panel (`order-assignment-*`)
- Shows the assignee, "Taken back: nobody touched it in time", two hand-overs, the "Needs a manager" badge, Change, and three history rows (Automatically: evenly, then two reclaims), each "from -> to" with an Automatic badge. Arabic reads right to left with the arrows turned.

### Fixed since the first run (re-shot and looked at)
1. **Working-hours ranges on phones:** start, "-" and end now sit on one line in both languages with the times whole ("09:00 AM", "06:00 PM"); Remove drops to its own line under the range (`dist-default-*-mobile`, `dist-page-*-mobile`, Sunday with two ranges). Desktop ranges keep the Remove button beside the times.
2. **Wilaya search placeholder:** now "Search by name or number" and fits at desktop and phone width in English (`dist-rule-dialog-en-*`); the Arabic copy is shortened too.
3. **Arabic date line in the panel:** reads "20/12/2026، 9:43 ص" in order, on one line (`order-assignment-ar-*`); the format's direction marks are dropped inside the shell's `LtrRun`. English panel unchanged ("Dec 20, 2026, 9:43 AM").
4. **"Hand-overs before escalation":** the label is one line on desktop and phone, both languages (`dist-default-*`, `dist-page-*`).

### Still open (filed or out of scope)
- Assignee column in the list says "Assigned"/"Unassigned", not the name (#540).
- Order-list checkboxes are 16 x 16 px and the time inputs show the browser's own AM/PM in Arabic pages (#539).
- The Arabic order-assignment shots in other cards (timeline, info) still use the unwrapped date formatter; only the Assignment panel was changed.

### Evidence gaps
- The bulk Assign result shows "Assigned 2, Already with them 1", no `refused` row. The refused outcome needs a target who cannot see the order's store, and the orders list shows the active store only (D4209), so no one list holds both an order Karim can and one he cannot see; there is no all-stores filter. Ticking the Arabic store's newest three includes o5, which a rule gave to Karim (it is also what puts him at 4 / 4), so "Already with them" is real. The `refused` row is in `api/assignee.md`.
- The 403 and 409 page states are only in the transcripts.
