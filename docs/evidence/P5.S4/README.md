# Evidence for P5.S4 (Yalidine, price sync and carrier webhooks)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P5.S4.sh` (with
`P5.S4-api.sh`, `P5.S4-screens.mjs` and `scripts/evidence/lib/*`); only "What was seen" is hand-written. Data is synthetic.

**No carrier was called.** The api and the worker run with their one way out to carriers replaced by a client that only
speaks to a synthetic carrier (`P5.S4-carrier-stub.mjs`), written from `plugins/carrier-yalidine/API-SOURCE.md`. So this
proves our side of the exchange, not Yalidine's API: that needs a real account, and the platform flag stays off until then.

Not shown, because no endpoint or screen can produce it yet: an exchange parcel (P5.S3 builds its screen; see
`plugins/carrier-yalidine/tests/contract`), and the price states "never" and "unusable".

- Image tagged `cod-platform:evidence-c9dcb703`, last image-relevant commit `c9dcb703c3a98a1bcf52f144836a1f631218a9c6`.

## API transcripts

| File | Endpoint |
| --- | --- |
| [\`api/connect.md\`](api/connect.md) | POST /delivery/carriers (Yalidine) |
| [\`api/delete-guard.md\`](api/delete-guard.md) | DELETE /delivery/carriers/:id while a pricing option names it (issue 622) |
| [\`api/dispatch.md\`](api/dispatch.md) | POST /orders/dispatch with a Yalidine account |
| [\`api/experimental-flag.md\`](api/experimental-flag.md) | The platform flag `experimental-carriers.enabled` |
| [\`api/fee-group-carrier.md\`](api/fee-group-carrier.md) | createDeliveryFeeGroup with a carrier account (issue 622) |
| [\`api/labels.md\`](api/labels.md) | POST /orders/labels and GET /orders/labels/:id (a carrier's own label) |
| [\`api/price-sync.md\`](api/price-sync.md) | POST /delivery/carriers/:id/price-sync |
| [\`api/undispatch.md\`](api/undispatch.md) | POST /orders/undispatch with a Yalidine account |
| [\`api/webhook-status.md\`](api/webhook-status.md) | POST /webhooks/:provider/:accountKey |
| [\`api/webhook-subscription.md\`](api/webhook-subscription.md) | GET /webhooks/:provider/:accountKey |

## Screenshots

`screens/<name>-{ar,en}-{desktop,mobile}.png` (1280 and 375 wide), and `screens/label-carrier.png`: the PDF the worker
made of the synthetic carrier's label, rendered by pdftoppm.

## Findings printed by the run (not failures)




## What was seen (all 41 screenshots, 2026-12-24, run 51502329046 on GitHub)

- Arabic pages are right to left and translated; "Yalidine" stays in Latin letters.
- The connect and edit forms, the six account states, the row menu, the price-update and delete-refused messages,
  the pricing screens and the carrier's label all render at both widths, with no third-party branding added.
- Saved credentials show only their last four characters.
- Not this session's, unchanged: the platform admin's sidebar says "Administration" in Arabic, its flags table scrolls
  sideways on a phone, and the seeded platform pricing option keeps its Arabic name in English.
