# Evidence for P4.S6 (spam rule builder)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P4.S6.sh` (with
`P4.S6-api.sh`, `P4.S6-screens.mjs`, the shared `scripts/evidence/lib/p3-s4-*` and the stub `P3.S4a-siteverify-stub.mjs`);
nothing here is hand-written except the "What was seen" notes. Data is synthetic: the demo seed's businesses and stores
(`demo.localhost` Arabic and `demo2.localhost` English of the first business, `second.localhost` of the second), one checkout product
in each of the first two, made-up buyers, fixed synthetic device ids and documentation addresses (RFC 5737). The rules'
names are written in English for both display languages: a rule's name is the merchant's own text.

- Image `cod-platform:local` (tagged `cod-platform:evidence-e4f9f3dd`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit `e4f9f3dd6312ebd45e8d7d1ae0e0d0dc2e5f703a`; the running storefront's
  `NEXT_DEPLOYMENT_ID` is `e4f9f3dd`.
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

`screens/<name>.png`, at most 300 KB each, 28 files, desktop 1280 × 800 and mobile 375 × 812 (touch),
`reducedMotion: reduce`, each `-{ar,en}-{desktop,mobile}`:

- `dash-rules-empty`: Settings, Spam protection, the rules block with no rule (the empty sentence, New rule, ready-made rules);
- `dash-rules-list`: the same with three rules (To Spam, Flag as suspicious, a switched-off Always accept): switch, Up, Down, Edit, Delete;
- `dash-rule-built`: the builder with a rule built by hand (wilaya 16 AND quantity 5 or more, To Spam) after "Check against recent orders";
- `dash-rule-template`: the builder opened from a ready-made rule;
- `dash-rule-error`: a refusal of the server on a condition row (a 3-digit phone prefix);
- `dash-rule-unsaved`: a saved rule edited, with the bar of unsaved changes;
- `dash-held-rule`: the held list with the `RULE` reason chip.

## Browser assertions in `scripts/evidence/P4.S6-screens.mjs`

- every dashboard shot: dir of the display language (ar rtl, en ltr), no sideways scroll, no framework name, no untranslated id
- held list: a held order shows the RULE reason chip in its language
- rule-built: wilaya 16 AND quantity 5+ built by hand; "Check against recent orders" answers with 3 matching orders
- rule-error: a 3-digit phone prefix is refused by the server and the refusal shows on its row, nothing saved
- rule-unsaved: editing a saved rule shows the unsaved-changes bar with Discard and Save

## Findings printed by the run (not failures)

- dash-held-rule-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1)
- dash-held-rule-ar-mobile: pointer targets under 24px:  (1x1)
- dash-held-rule-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (1x1)
- dash-held-rule-en-mobile: pointer targets under 24px:  (1x1)
- dash-rule-built-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-built-ar-mobile: pointer targets under 24px:  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-built-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-built-en-mobile: pointer targets under 24px:  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-error-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (32x18),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-error-ar-mobile: pointer targets under 24px:  (32x18),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-error-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (32x18),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-error-en-mobile: pointer targets under 24px:  (32x18),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-template-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-template-ar-mobile: pointer targets under 24px:  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-template-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-template-en-mobile: pointer targets under 24px:  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-unsaved-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-unsaved-ar-mobile: pointer targets under 24px:  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-unsaved-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rule-unsaved-en-mobile: pointer targets under 24px:  (32x18),  (1x1),  (1x1),  (1x1),  (1x1),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1)
- dash-rules-empty-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (32x18),  (1x1)
- dash-rules-empty-ar-mobile: pointer targets under 24px:  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (32x18),  (1x1)
- dash-rules-empty-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (32x18),  (1x1)
- dash-rules-empty-en-mobile: pointer targets under 24px:  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (32x18),  (1x1)
- dash-rules-list-ar-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (32x18),  (1x1), Big quantity in one wilaya (164x20), تشغيل أو إيقاف القاعدة Big quantity in one wilaya (32x18),  (1x1), Form filled in seconds (139x20), تشغيل أو إيقاف القاعدة Form filled in seconds (32x18),  (1x1), Our own number (105x20), تشغيل أو إيقاف القاعدة Our own number (32x18),  (1x1)
- dash-rules-list-ar-mobile: pointer targets under 24px:  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (32x18),  (1x1), Big quantity in one wilaya (164x20), تشغيل أو إيقاف القاعدة Big quantity in one wilaya (32x18),  (1x1), Form filled in seconds (139x20), تشغيل أو إيقاف القاعدة Form filled in seconds (32x18),  (1x1), Our own number (105x20), تشغيل أو إيقاف القاعدة Our own number (32x18),  (1x1)
- dash-rules-list-en-desktop: pointer targets under 24px: Toggle Sidebar (16x800),  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (32x18),  (1x1), Big quantity in one wilaya (173x20), Turn the rule Big quantity in one wilaya on or off (32x18),  (1x1), Form filled in seconds (147x20), Turn the rule Form filled in seconds on or off (32x18),  (1x1), Our own number (110x20), Turn the rule Our own number on or off (32x18),  (1x1)
- dash-rules-list-en-mobile: pointer targets under 24px:  (16x16),  (1x1),  (16x16),  (1x1),  (16x16),  (1x1),  (32x18),  (1x1), Big quantity in one wilaya (173x20), Turn the rule Big quantity in one wilaya on or off (32x18),  (1x1), Form filled in seconds (147x20), Turn the rule Form filled in seconds on or off (32x18),  (1x1), Our own number (110x20), Turn the rule Our own number on or off (32x18),  (1x1)

