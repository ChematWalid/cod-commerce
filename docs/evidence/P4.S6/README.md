# Evidence for P4.S6 (spam rule builder)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P4.S6.sh` (with
`P4.S6-api.sh`, `P4.S6-screens.mjs`, the shared `scripts/evidence/lib/p3-s4-*` and the stub `P3.S4a-siteverify-stub.mjs`);
nothing here is hand-written except the "What was seen" notes. Data is synthetic: the demo seed's businesses and stores
(`demo.localhost` Arabic and `demo2.localhost` English of the first business, `second.localhost` of the second), one checkout product
in each of the first two, made-up buyers, fixed synthetic device ids and documentation addresses (RFC 5737). The rules'
names are written in English for both display languages: a rule's name is the merchant's own text.

- Image `cod-platform:local` (tagged `cod-platform:evidence-69bfe3a0`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit `69bfe3a0824e1cfdb5db8c2c8f05d9de055555eb`; the running storefront's
  `NEXT_DEPLOYMENT_ID` is `69bfe3a0`.
- Compose project `cod-evidence`: api, worker, storefront (host port 23001, `APP_ENV=development`). Turnstile is on and
  checked at the local siteverify stub with Cloudflare's published TEST keys. The stores run the default protection level.

## API transcripts

Ids and channel tokens are placeholders (`<STORE_DEMO>`, `<RULE_SPAM>`, …); every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [`api/spam-rules.md`](api/spam-rules.md) | `GET /spam/rules/schema`; `GET /spam/rules` empty; three rules created (201); an eleventh condition refused (400, `spam.rule.too-many-conditions`); a 3-digit phone prefix refused (400, `spam.rule.value-too-short`); update; `PUT /spam/rules/order`; the other business's list (empty) and its update and delete of a foreign rule (404) |
| [`api/spam-rules-backtest.md`](api/spam-rules-backtest.md) | `POST /spam/rules/backtest`: counts and hint codes for a saved rule's draft over 8 recent orders, a draft with a device condition (`skippedConditions`, `partial`), an invalid draft (400), the other business (no orders) |
| [`api/spam-rules-effects.md`](api/spam-rules-effects.md) | A velocity rule holding a device's third submit (not its second), the held list's `RULE` reason, the rule deleted (204), a quantity rule hold, a Flag rule marking a placed order, and the `codOrders` GraphQL read (`riskLevel` `suspicious`, `riskReasons` `RULE:<id>`) |

## Screenshots

`screens/<name>.png`, at most 300 KB each, 36 files, desktop 1280 × 800 and mobile 375 × 812 (touch),
`reducedMotion: reduce`, each `-{ar,en}-{desktop,mobile}`:

- `dash-rules-empty`: Settings, Spam protection, the rules block with no rule (the empty sentence, New rule, ready-made rules);
- `dash-rules-list`: the same with three rules (To Spam, Flag as suspicious, a switched-off Always accept): switch, Up, Down, Edit, Delete;
- `dash-rule-built`: the builder with a rule built by hand (wilaya 16 AND quantity 5 or more, To Spam) after "Check against recent orders";
- `dash-rule-template`: the builder opened from a ready-made rule;
- `dash-rule-error`: a refusal of the server on a condition row (a 3-digit phone prefix);
- `dash-rule-unsaved`: a saved rule edited, with the bar of unsaved changes;
- `dash-held-rule`: the held list with the `RULE` reason chip.
- `dash-held-list` and `dash-held-devices`: the held orders screen (List with one row selected, so the bulk bar shows; By device), five holds
  (two by rules, three test orders). Same names as P4.S5's, which are the "before": [`../P4.S5/screens/dash-held-list-*`](../P4.S5/screens)
  and [`../P4.S5/screens/dash-held-devices-*`](../P4.S5/screens), each `-{ar,en}-{desktop,mobile}` (P4.S5 mobile is 390 px wide, these 375).

## Browser assertions in `scripts/evidence/P4.S6-screens.mjs`

- every dashboard shot: dir of the display language (ar rtl, en ltr), no sideways scroll, no framework name, no untranslated id
- held list: a held order shows the RULE reason chip, naming its rule, in its language
- rule-built: wilaya 16 AND quantity 5+ built by hand; "Check against recent orders" answers with 3 matching orders
- rule-error: a 3-digit phone prefix is refused by the server and the refusal shows on its row, nothing saved
- rule-unsaved: editing a saved rule shows the unsaved-changes bar with Discard and Save

## Findings printed by the run (not failures)

- dash-held-devices-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1)
- dash-held-devices-ar-mobile: pointer targets under 24px:  (1x1)
- dash-held-devices-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1)
- dash-held-devices-en-mobile: pointer targets under 24px:  (1x1)
- dash-held-list-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-held-list-ar-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-held-list-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-held-list-en-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-held-rule-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-held-rule-ar-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-held-rule-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-held-rule-en-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-built-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-built-ar-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-built-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-built-en-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-error-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-error-ar-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-error-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-error-en-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-template-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-template-ar-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-template-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-template-en-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-unsaved-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-unsaved-ar-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-unsaved-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rule-unsaved-en-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rules-empty-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rules-empty-ar-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rules-empty-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rules-empty-en-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rules-list-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rules-list-ar-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rules-list-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)
- dash-rules-list-en-mobile: pointer targets under 24px:  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1)

## What was seen (§3a.17)

Every one of the 36 PNGs was opened and read by eye (2026-12-05, stack built from `69bfe3a0`). The run's "findings" list above
is now short and benign: the `(1x1)` entries are the visually hidden inputs behind each switch, checkbox and radio, and
"Toggle Sidebar (16x800)" is the shell's own sidebar rail, not this plugin.

**Before / after pairs for the held orders screen.** `screens/dash-held-list-*` and `screens/dash-held-devices-*` have the same
names as P4.S5's, which are the "before" ([`../P4.S5/screens/`](../P4.S5/screens), mobile there is 390 px wide, here 375).
Before: a table of Buyer, Why held, Received with "Not spam" and "Discard" on every row, the wilaya as "Wilaya 16", no
amount, no selection, "Discard all" in the title row. After (seen here): a selection column with a header checkbox (shows the
indeterminate dash when some rows are selected); a bulk bar "Selected: 1" with Not spam, Discard and "Discard and block device";
the order's total and item count ("3,700 DZD", "1 item" / "5 items"; Arabic "د.ج 3,700", "قطعة واحدة" / "5 قطع"); the wilaya
by name beside its code ("Alger 16", Arabic "الجزائر 16"); one primary "Not spam" per row and a "⋮" row menu for the rest; a
labelled "Search" field above the list; and a count line ("5 held orders", Arabic "5 طلبات موقوفة") with "Discard all" beside
it when nothing is selected. Mobile is cards with the same content and the checkbox at the card's start. By device: four
cards with Held, Orders in 24 h, Numbers, Wilayas, the last order and its date, "Show orders" and "Discard N and block device".
`dash-held-rule-*` is the same list with nothing selected, for the count line and "Discard all".

**Every screen:** own shell only (store name `Demo Store`, "Credits", "CodShop Assistant"; no third-party product or framework
name). Arabic right to left (sidebar on the right, tabs, tables, grids, radios and the switch knob mirrored, phones left to
right), English left to right. Every label is translated, no raw message id, nothing overflows sideways at 375 px. The
"Verify your email" banner is the seeded owner's unverified address.

**Earlier defects, each checked in the new shots:**

| Earlier defect | Now |
| --- | --- |
| Arabic grammar of the rule summary | **Fixed.** `dash-rules-list-ar-*` reads "الولاية هي إحدى 16 والكمية لا تقل عن 5". The seconds row reads "ثواني ملء النموذج لا تزيد عن 3". |
| RULE chip never names the rule | **Fixed.** "Matched your rule: Big quantity in one wilaya" (Arabic "طابق قاعدتك: …"); a rule deleted since the hold reads "Matched a rule you deleted" (Arabic "طابق قاعدة حذفتها"). Both seen in `dash-held-*`. |
| Touch targets under 24 px | **Fixed.** The run lists no switch, radio, link or button under 24 px (switches were 32 × 18, radios 16 × 16, the rule link 20 high); the radios in the protection form and action picker are visibly larger. |
| Wilaya picker was a bare 01-69 grid | **Fixed.** Each wilaya by name with its code, two columns (one on a phone), a "Search wilayas" box and "1 wilaya picked: Alger" (Arabic "ولاية واحدة محددة: الجزائر"); the 16 row is ticked. |
| "Back to your rules" looked like plain text | **Fixed.** An underlined link with an arrow; in Arabic the arrow points right, as a back link should in right to left. |
| Mobile "Remove" alone on a line | **Fixed.** On a phone it sits beside the operator select (en and ar), one line less per condition. |
| Prefix error said "characters" | **Fixed.** "Each value needs at least 4 digits." (Arabic "4 أرقام"). |
| Hints result: the "not enough orders" line was bold | **Fixed.** Both lines are regular weight: "3 of your last 11 orders match this rule." then "Not enough orders to judge this rule: you have 11, and at least 30 are needed." |
| P4.S5 mobile By device: "Wilayas: 1" wraps to its own line | **Still there**, en and ar (`dash-held-devices-*-mobile`): the facts line is one long sentence. |

**New defects and notes:**

1. **By device cards cannot be told apart** (`dash-held-devices-*`): all four read "Android · Chrome · Phone" (Arabic "Android ·
   Chrome · هاتف"); with several devices of one kind the merchant cannot tell which is which except by the last buyer's name.
   Component: `plugins/spam/dashboard/components/device-card.tsx`.
2. **Arabic By device facts line** (`dash-held-devices-ar-mobile`): the separator dots land at line ends and the title mixes
   directions ("هاتف · Android · Chrome" reads reversed). Same component.
3. **Wilaya names are the French forms in the English dashboard** ("Alger", "Béjaïa", "Sétif", "Blida"), by design of the
   names table (`model/wilaya-names.ts`); worth a product call whether English should read "Algiers".
4. **Capture artefact, not a UI defect:** the builder shots with the wilaya picker (`dash-rule-built-*-mobile`,
   `dash-rule-unsaved-*`) have a large empty area below the page. The script sizes the viewport to the tallest scroller, and
   the picker's inner list (69 rows) is one; capped at 4200 px. `withWholeContent` in `P4.S6-screens.mjs` could skip
   scrollers that are not the page's.
5. **Row menu "⋮" and the row checkboxes** (held list) are about 24 px; they pass the 24 px check but are small on a phone.
6. **The hints panel never reaches a kept-share line or "too broad"** here (11 orders, none delivered): still not shown.
7. Gap, not a defect: no shot of the 25-rule cap or of read-only rules, which need another seeded member.

**Per screen, in short:** `dash-rules-empty`: rules block with "No rules yet…", New rule and six ready-made cards, clear.
`dash-rules-list`: three rows (To Spam, Flag as suspicious, a switched-off grey Always accept), Up/Down disabled at the ends,
Edit, Delete, rule names in English inside the Arabic rows. `dash-rule-built`: name typed, Wilaya picker with Alger ticked,
Quantity at least 5, To Spam, the check answered, the unsaved bar. `dash-rule-template`: the in-app + fast-form template with
three apps pressed. `dash-rule-error`: "Fix 1 problem below" and the row's refusal in dark red, chip `055` kept, page stays.
`dash-rule-unsaved`: a saved rule edited (focus ring visible), the bar at the foot, picker loaded from the saved rule.
