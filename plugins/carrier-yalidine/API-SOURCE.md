# Yalidine platform API: sources

Read 2026-12-22. **No official documentation is publicly readable** (`https://yalidine.app/app/dev/docs/api/index.php` answers 403; the API hosts redirect to the merchant login). Everything below is **third-party and unconfirmed**. Nothing was built from it yet: see the open question in `docs/roadmap/plans/P5.S4-plan.md`.

| Key | Source |
|---|---|
| M | `github.com/Meykiio/yalidine-integration-skill`, `references/` (api, webhooks, troubleshooting) |
| S | `github.com/syscli/yalidine-node` (`src/types.ts`, `src/http.ts`, `src/errors.ts`) |
| D | `github.com/developing-off/dz-delivery`, `docs/PROVIDERS.md` (says it was checked against the login-only docs) |
| C | `github.com/PiteurStudio/CourierDZ`, `YalidineProviderIntegration.php` |

## What they say
- Auth: headers `X-API-ID`, `X-API-TOKEN`. Hosts `api.yalidine.app/v1/`, `api.guepex.app/v1/`. No host found for Economiqua or WeCan.
- Limits per account: 5/s, 50/min, 1000/h, 10000/day; 429 carries `Retry-After`. Bad credentials: 401 or 403.
- `POST /parcels/`: JSON array; names (not ids) for wilaya and commune; `stopdesk_id` from `/centers`; answer keyed by `order_id` with `success`, `tracking`, `label` (URL), `message`. **Deduplication on `order_id`: unknown. No delayed-creation figure, batch limit or error message list.**
- `GET /parcels/?order_id=` / `/parcels/{tracking}`; `DELETE` only while `En préparation`. No validate step.
- Labels: `label` / `labels` URLs on `yalidine.app` or `guepex.app`; format not stated.
- Status strings (36, list M; S lists 30): Pas encore expédié, A vérifier, En préparation, Pas encore ramassé, Prêt à expédier, En passation, Ramassé, Bloqué, Débloqué, Transfert, Expédié, Centre, En localisation, Vers Wilaya, En transit, Reçu à Wilaya, En attente du client, Prêt pour livreur, Sorti en livraison, En attente, Annulé, En alerte, Alerte résolue, Tentative échouée, Livré, Echèc livraison, Retour vers centre, Retourné au centre, Retour transfert, Retour groupé, Retour à retirer, Retour non retiré, Colis abandonné, Retour vers vendeur, Retourné au vendeur, Echange échoué. D adds Vers Station, En station, Dispatché, Supprimé.
- Webhooks (source M only): `X-YALIDINE-SIGNATURE` = HMAC-SHA256 of the raw body (lowercase hex in M's sample); body `{type, events:[{event_id, occurred_at, data:{tracking, status, reason}}]}`; `GET ?subscribe=1&crc_token=` must echo the token; 7 retries.
- Fees: `GET /fees/?from_wilaya_id=&to_wilaya_id=` with `per_commune` `express_home`/`express_desk`, `oversize_fee` per kg over 5. Also `/wilayas`, `/communes`, `/centers`.
- "Goupex": no official source. One SDK uses `goupex` as its id for the Guepex API; the spelling is left as it is in the catalogue.
