# Evidence for P5.S5 (the Ecotrack carrier family)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P5.S5.sh` (with
`P5.S5-api.sh`, `P5.S5-screens.mjs` and `scripts/evidence/lib/*`). Data is synthetic.

**No carrier was called.** The api and the worker run with their one way out to carriers replaced by a client that only
speaks to a synthetic carrier (`P5.S5-carrier-stub.mjs`), written from `plugins/carrier-ecotrack/API-SOURCE.md`. So this
proves our side of the exchange, not the carrier's API or any host: that needs a real account, and the platform flag stays
off until then.

Not shown: the scheduled poll itself (`carrier-poll-tick` checks a new parcel hours later; a manual refresh takes the
same adapter call), and the address check of what a public name resolves to (in the replaced client).

- Image tagged `cod-platform:evidence-28c94795`, last image-relevant commit `28c94795154b84f10192ef9bcece6993ebd038a6`.

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/connect.md`](api/connect.md) | POST /delivery/carriers (Ecotrack) |
| [`api/dispatch.md`](api/dispatch.md) | POST /orders/dispatch with an Ecotrack account |
| [`api/experimental-flag.md`](api/experimental-flag.md) | The platform flag `experimental-carriers.enabled` |
| [`api/labels.md`](api/labels.md) | POST /orders/labels and GET /orders/labels/:id (a carrier's own label) |
| [`api/price-sync.md`](api/price-sync.md) | POST /delivery/carriers/:id/price-sync |
| [`api/refresh.md`](api/refresh.md) | POST /orders/tracking/refresh with an Ecotrack account |
| [`api/refusals.md`](api/refusals.md) | POST /delivery/carriers, refused |
| [`api/validate.md`](api/validate.md) | POST /orders/validate with an Ecotrack account |

## Screenshots

`screens/<name>-{ar,en}-{desktop,mobile}.png` (1280 and 375 wide), and `screens/label-carrier.png`: the PDF the worker
made of the synthetic carrier's label, rendered by pdftoppm.

## Findings printed by the run (not failures)

## What was seen (all 25 screenshots, 2026-12-24, run 51597940848 on GitHub)

- The catalogue offers Ecotrack, DHD, Anderson, TSL, Navex, 48HR and Packers; 48HR 2 still says "Coming soon".
- Ecotrack asks for an address and a token, DHD for the token only. A private address is refused under its field.
- The accounts list tells when DHD's prices were updated, and that no pricing option uses the other account.
- Tracking shows our stage with the carrier's own word below it, and the courier's notes.
- Arabic pages are right to left and translated; company names stay in Latin letters. No third-party branding is added.
- The carrier's word reads "en livraison", without underscores, and `https://` reads right in the Arabic address message; both were wrong in the first run (51579055993).
- Not this session's, unchanged: the date fields show the browser's own `mm/dd/yyyy` in Arabic too.
