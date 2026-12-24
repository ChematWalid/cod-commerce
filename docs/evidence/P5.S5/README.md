# Evidence for P5.S5 (the Ecotrack carrier family)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P5.S5.sh` (with
`P5.S5-api.sh`, `P5.S5-screens.mjs` and `scripts/evidence/lib/*`). Data is synthetic.

**No carrier was called.** The api and the worker run with their one way out to carriers replaced by a client that only
speaks to a synthetic carrier (`P5.S5-carrier-stub.mjs`), written from `plugins/carrier-ecotrack/API-SOURCE.md`. So this
proves our side of the exchange, not the carrier's API or any host: that needs a real account, and the platform flag stays
off until then.

The scheduled poll (`carrier-poll-tick`) is shown in `api/gone-at-carrier.md` only; the other statuses come from a manual
refresh, which takes the same adapter call. Not shown: the address check of what a public name resolves to (in the
replaced client).

- Image tagged `cod-platform:evidence-f83595f9`, last image-relevant commit `f83595f947d88838d77f173f19565696b86a6ba4`.

## API transcripts

| File | Endpoint |
| --- | --- |
| [`api/connect.md`](api/connect.md) | POST /delivery/carriers (Ecotrack) |
| [`api/dispatch.md`](api/dispatch.md) | POST /orders/dispatch with an Ecotrack account |
| [`api/experimental-flag.md`](api/experimental-flag.md) | The platform flag `experimental-carriers.enabled` |
| [`api/gone-at-carrier.md`](api/gone-at-carrier.md) | GET /orders/tracking/:id of a parcel the carrier no longer has |
| [`api/labels.md`](api/labels.md) | POST /orders/labels and GET /orders/labels/:id (a carrier's own label) |
| [`api/price-sync.md`](api/price-sync.md) | POST /delivery/carriers/:id/price-sync |
| [`api/refresh.md`](api/refresh.md) | POST /orders/tracking/refresh with an Ecotrack account |
| [`api/refusals.md`](api/refusals.md) | POST /delivery/carriers, refused |
| [`api/validate.md`](api/validate.md) | POST /orders/validate with an Ecotrack account |

## Screenshots

`screens/<name>-{ar,en}-{desktop,mobile}.png` (1280 and 375 wide), and `screens/label-carrier.png`: the PDF the worker
made of the synthetic carrier's label, rendered by pdftoppm.

## Findings printed by the run (not failures)



## What was seen (all 29 screenshots, 2026-12-24, run 51630544324 on GitHub)

- The catalogue offers Ecotrack, DHD, Anderson, TSL, Navex, 48HR and Packers; 48HR 2 still says "Coming soon".
- Ecotrack asks for an address and a token, DHD for the token only. A private address is refused under its field.
- The accounts list tells when DHD's prices were updated, and that no pricing option uses the other account.
- Tracking shows our stage with the carrier's own word below it, and the courier's notes.
- A parcel its carrier no longer has shows "No longer at the delivery company" with the time, in the list and in its panel, and the panel says what to do. On an English phone that badge was cut off in the run before (51620855096); it now grows with its text.
- Arabic pages are right to left and translated; company names stay in Latin letters. No third-party branding is added.
- The carrier's word reads "en livraison", without underscores, and `https://` reads right in the Arabic address message; both were wrong in the first run (51579055993).
- Not this session's, unchanged: the date fields show the browser's own `mm/dd/yyyy` in Arabic too.
