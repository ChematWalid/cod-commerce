# Ecotrack platform API: sources

Read 2026-12-24. The official documentation is public, but **its author is unverified**: the Postman page names no company site, no host and no contact, and nothing was tried on a real account. The adapter is built from it as facts only: nothing was copied, installed or run, and no carrier host was contacted. It is `experimental`, so it stays behind the platform flag `experimental-carriers.enabled` (off) until these facts are checked on a real account.

| Key | Source | Version |
| --- | --- | --- |
| O | `documenter.getpostman.com/view/14517169/Tz5je15g`, "API Public ECOTRACK" (official by its own words) | published 2021-03-05, examples up to 2025 and later |
| CDZ | `github.com/PiteurStudio/CourierDZ` | `880a8a2` (2026-01-12) |
| DZD | `github.com/developing-off/dz-delivery` | `0d02bfd` (2026-11-22) |
| DZC | `github.com/ZaouiAmine/dzcouriers` | `d998836` (2026-12-04) |
| VAR | `github.com/KaziSTM/vargo` | `12b73dd` (2026-06-22) |
| MOS | npm `@mostajs/ecotrack` | 0.2.1 |
| DZS | `github.com/DZBuild-com/dzship` | `14d9a55` (2026-11-22) |

Everything but O is **third-party and unconfirmed**.

## What the adapter relies on

| Fact | Sources | How it is used |
| --- | --- | --- |
| Base `<origin>/api/v1/`, `Authorization: Bearer <token>` | O | every request |
| `GET validate/token?api_token=` → `{success, message}`: `VALID_TOKEN`, `INVALID_TOKEN`, `TOKEN_NOT_ALLOWED` | O | the check; the two refusals are a refused login in any answer |
| Limits per user or address: 50/min, 1500/h, 15000/day; 429 with `Retry-After` | O | paced at 5 at once and 37 a minute, 750 at once and an hour, 7500 at once and a day (`data/systems.json`, D5518) |
| `POST create/orders` `{orders: {"0": {…}}}`, at most 100; answer `{results: {<reference>: …}}`, 422 when one is refused | O (one example of each) | create; each entry is read by itself |
| Fields `reference, nom_client, telephone (9 or 10 digits), adresse, code_postal, commune, code_wilaya (1–58), montant (delivery included), remarque, produit, stock, type (1 delivery, 2 exchange), stop_desk, weight, produit_a_recuperer`; texts of at most 255 characters | O | `domain/parcel-payload.ts`; longer texts are cut |
| Error 10001 = no longer changeable, 10002 = wilaya not served | O | 10002 is a sure refusal; an unknown code is looked up first |
| `POST valid/order?tracking=`, `DELETE delete/order?tracking=` (only before validation); 422 `errors.tracking` = unknown parcel | O (the 422 is shown for other requests than the delete) | validate, cancel |
| `GET get/orders?page=&start_date=`: 40 a page, the last 90 days by default, archived parcels left out | O | `findParcel`, for a reference of at most 80 days |
| `GET get/orders/status?api_token=&trackings=&status=all`, at most 100 → `{data: {<tracking>: {status, driver_phone, activity: [{reason, details, driver, date, time}]}}}` | O | statuses; the latest 10 remarks, never the driver's name |
| `GET get/tracking/info?tracking=` → `{activity: …}`; 422 `errors.tracking` = unknown parcel | O | the proof that a parcel is gone, and that a refused deletion means so (D5521) |
| `GET get/order/label?tracking=` answers a PDF | O, CDZ, DZC, DZS | labels |
| `GET get/wilayas`, `GET get/communes?wilaya_id=`; the communes come as an array or as an object keyed by index | O | matched by name |
| `GET get/fees` → `livraison[{wilaya_id, tarif, tarif_stopdesk}]`, prices as text, one per wilaya | O | prices; the other operations are not read |
| A price of 0 means not offered | DZD only (O shows zeros, without a word on them) | no home price: no row; no desk price: the home price |

Status words: the 19 of `get/orders/status` (O) and `prete_a_preparer` (DZD only), in `data/statuses.json`. Accents, case and separators are ignored, since O itself writes both `paye_et_archive` and `payé_et_archivé`.

## Hosts (all unconfirmed)

O names no host. A wrong one would send a merchant's token to another company.

| System | Host used | Who says so | Who says otherwise |
| --- | --- | --- | --- |
| `ecotrack` | typed by the merchant | — | — |
| `dhd` | `platform.dhd-dz.com` | DZD, DZC, VAR | CDZ: `dhd.ecotrack.dz` (DZC keeps it as a second address) |
| `anderson` | `anderson.ecotrack.dz` | CDZ, VAR | DZD: `anderson-ecommerce.ecotrack.dz` (claims a live check) |
| `tsl` | `tsl.ecotrack.dz` | CDZ, DZC | — |
| `navex` | `navexdelivery.ecotrack.dz` | VAR; DZC only by a naming pattern | — (the weakest: one source) |
| `48hr` | `48hr.ecotrack.dz` | CDZ, DZD, DZC, VAR | — |
| `packers` | `packers.ecotrack.dz` | CDZ, DZD, VAR; DZC by a naming pattern | — |

48HR 2 has no source, so it is not registered (D5509).

## Contradictions

- **Token:** O wants the Bearer header; MOS says a real instance reads only `?api_token=` on `validate/token`. That request carries the query parameter in O too.
- **Limits:** the text of O says 50 a minute; its older examples carry `X-RateLimit-Limit: 120` or 60. We keep to the text.
- **Delete:** O answers `{success, message}`; DZD, DZC and MOS also handle `{delete: "success" | "fail"}`, which we read as no answer.
- **Label:** a PDF (O, CDZ, DZC, DZS), or a redirect to one (MOS).
- **After validation:** O refuses a change with 10001; DZD says it is ignored without a word.
- **Wilayas:** O's example lists 47 of the first 48, its communes and prices go up to 58. Ours are 69 (law 26-06): a new one is priced and matched under the wilaya its communes came from (D5512).

## Not used

- `create/order`: it puts the buyer's name, phone and address in the URL (D5513).
- **The value of the goods:** no field for it is documented, so `ParcelInput.goodsValue` is not sent. The carrier only learns `montant`, which is 0 for an exchange that collects nothing.
- `telephone_2`, `boutique`, `fragile`, `gps_link`, `quantite` and stock kept at the carrier (`stock` is always 0).
- `ask_collection`: no pickup is requested (D5508).
- `update/order`, `add/maj`, `get/maj`, `ask/for/order/return`, `valid/returns`, `get/desks`, `get/products/list`, `get/trackings/info`.
- DZD and DZC send a commune's `code_postal` as the code of its desk. O does not say so; we send the commune's own `code_postal` with every parcel.

## To confirm on a real account

- Every host above.
- That `reference` keys the answer of `create/orders`. Ours is all digits, and PHP renumbers such keys when it merges arrays; an answer without our reference is unclear and looked up.
- What a repeated `reference` does, and how late a create may still land (we wait 15 min).
- Whether `prete_a_expedier` means before or after validation (D5505).
- Whether `retour_recu` means that the merchant has the goods.
- Whether `montant: 0` is taken for an exchange, and what `produit_a_recuperer` may hold.
- The unit of `weight` (sent as whole kilograms, rounded up) and whether it may be left out.
- The time zone of the remarks (read as `utcOffset`, +01:00) and of `start_date`.
- What a wrong token gets from the other requests (O shows no 401).
- How soon a parcel is archived: archived ones are left out of `get/orders`, so `findParcel` would say "none" for one (D5506).
- The format of the label, and whether limits count per account or per address.
