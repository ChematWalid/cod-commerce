# Evidence for P5.S6 (ZR Express, Maystro and NOEST)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by `scripts/evidence/P5.S6.sh` (with
`P5.S6-api.sh`, `P5.S6-screens.mjs` and `scripts/evidence/lib/*`); only "What was seen" is hand-written. Data is synthetic.

**No carrier was called.** The api and the worker run with their one way out to carriers replaced by a client that only
speaks to synthetic carriers (`P5.S6-carrier-stub.mjs`), written from the `API-SOURCE.md` of `plugins/carrier-zr` and
`plugins/carrier-maystro`. So this proves our side of the exchange, not the carriers' APIs: that needs real accounts, and
the platform flag stays off until then. NOEST was asked nothing at all, which the run checks at the synthetic carriers.

Not shown: an exchange parcel, the validation of a ZR Express parcel by hand, Maystro's own labels, statuses that are
polled, and two first dispatches of one variant with Maystro at the same moment.

- Image tagged `cod-platform:evidence-d6708117`, last image-relevant commit `d670811762942c954528d53961d6409ed03c37f1`.

## API transcripts

| File | Endpoint |
| --- | --- |
| [\`api/carriers-catalogue.md\`](api/carriers-catalogue.md) | GET /delivery/carriers/catalogue |
| [\`api/connect-maystro.md\`](api/connect-maystro.md) | POST /delivery/carriers (Maystro) |
| [\`api/connect-noest.md\`](api/connect-noest.md) | POST /delivery/carriers (NOEST) |
| [\`api/connect-zr.md\`](api/connect-zr.md) | POST /delivery/carriers (ZR Express) |
| [\`api/dispatch-maystro.md\`](api/dispatch-maystro.md) | POST /orders/dispatch with a Maystro account |
| [\`api/dispatch-zr.md\`](api/dispatch-zr.md) | POST /orders/dispatch with a ZR Express account |
| [\`api/experimental-flag.md\`](api/experimental-flag.md) | The platform flag `experimental-carriers.enabled` |
| [\`api/isolation.md\`](api/isolation.md) | Another business on these accounts |
| [\`api/noest-not-ready.md\`](api/noest-not-ready.md) | Sending with a NOEST account |
| [\`api/undispatch-maystro.md\`](api/undispatch-maystro.md) | POST /orders/undispatch with a Maystro account |
| [\`api/volumetric-weight.md\`](api/volumetric-weight.md) | POST /orders/quote with ZR Express's volumetric weight |
| [\`api/webhook-zr.md\`](api/webhook-zr.md) | POST /webhooks/zr-express/:accountKey |

## Screenshots

`screens/<name>-{ar,en}-{desktop,mobile}.png` (1280 and 375 wide).

## Findings printed by the run (not failures)

## What was seen (2026-12-24, run on GitHub)

- All 20 pictures were opened: own branding only, no untranslated text, Arabic right to left, carrier names in Latin
  letters on the Arabic screens, no sideways scroll on phones.
- **Forms:** ZR Express asks for the id, the key and an optional webhook secret, and alone has the volumetric allowance.
  Maystro has no "validate on dispatch" switch. NOEST says above its fields that parcels cannot be sent with it yet.
- **Accounts:** ZR Express and Maystro are active, ZR with the time its prices were updated; NOEST shows "Not checked" and
  the notice. A first run said "You can save this account" there, of an account already saved: reworded.
- **Refused dispatch:** the order is named, with the reason and what to do; it stays Confirmed.
- **Volumetric weight:** 30 x 30 x 40 cm costs 150 DZD more once the account has an allowance of 5 kg (7.2 kg volumetric,
  3 kg over at 50 DZD).
- An event's time is never later than the server's clock, so the history may show a webhook a moment earlier than it says.
