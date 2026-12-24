# Evidence for P5.S7 (Elogistia, and the forms of Ecom Delivery, Zimou and Osen)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P5.S7.sh` (with
`P5.S7-api.sh`, `P5.S7-screens.mjs` and `scripts/evidence/lib/*`); only "What was seen" is hand-written. Data is synthetic.

**No carrier was called.** The api and the worker speak only to a synthetic carrier (`P5.S7-carrier-stub.mjs`), written
from `plugins/carrier-elogistia/API-SOURCE.md`. So this proves our side of the exchange, not Elogistia's API: that needs
a real account, and the platform flag stays off until then.

- Image tagged `cod-platform:evidence-a95bfcc0`, last image-relevant commit `a95bfcc0ea908a169bd61bc03f1dff714578655e`.

## API transcripts

| File | Endpoint |
| --- | --- |
| [\`api/connect-only.md\`](api/connect-only.md) | A carrier that can be connected and not used yet (Zimou) |
| [\`api/connect.md\`](api/connect.md) | POST /delivery/carriers (Elogistia) |
| [\`api/dispatch.md\`](api/dispatch.md) | POST /orders/dispatch with an Elogistia account |
| [\`api/labels.md\`](api/labels.md) | POST /orders/labels and GET /orders/labels/:id (a carrier's own label) |
| [\`api/prices.md\`](api/prices.md) | Elogistia prices in a pricing option |
| [\`api/undispatch.md\`](api/undispatch.md) | POST /orders/undispatch with an Elogistia account |

## Screenshots

`screens/<name>-{ar,en}-{desktop,mobile}.png` (1280 and 375 wide), and `screens/label-carrier.png`: the PDF the worker
made of the synthetic carrier's label, rendered by pdftoppm.

## Findings printed by the run (not failures)



## What was seen

Every picture was opened on 2026-12-24.

- **Catalogue:** with the flag open, Elogistia, Ecom Delivery, Zimou Express and Osen Express can be chosen; carriers
  without an adapter say "Coming soon" / "قريبًا". Names stay in Latin letters on the Arabic screens.
- **Forms:** Ecom Delivery asks for a key and a token, Zimou and Osen for a token, Elogistia for a key. The three that
  cannot send yet show the notice above the fields; Elogistia shows none. Arabic runs right to left, phones have no
  sideways scroll.
- **Accounts:** Elogistia is active, with the time its prices were updated. Zimou shows "Not checked" and the notice.
- **Carrier label:** the synthetic carrier's PDF, with the parcel's own tracking number.
- **Tracking:** the parcel the poll job followed is "Delivered" / "تم التوصيل", with the carrier's own word "Livrée" under it.
