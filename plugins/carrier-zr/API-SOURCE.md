# ZR Express API: sources

Read 2026-12-24. Only two official sources decide what the adapter does; facts only, nothing was copied, installed, run or called. No request was ever sent to the carrier.

| Key | Source                                                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Z   | ZR Express's own docs, `https://docs.zrexpress.app` (public): the guides getting-started, authentication, webhook-\*, and the reference page of each endpoint below |
| V   | Svix, who sends the carrier's webhooks: `https://docs.svix.com/receiving/verifying-payloads/how-manual`                                                             |

The adapter is `experimental`, so it stays behind the platform flag `experimental-carriers.enabled` (off) until the list at the end is checked with a real account. The carrier's older API (procolis) has no official docs and is not used.

## What the adapter relies on (Z)

| Fact                                                                                                                                                                 | How it is used                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Host `api.zrexpress.app/api/v1`; headers `X-Api-Key` and `X-Tenant`                                                                                                  | `data/systems.json`; the connect form's two fields                                                                       |
| 401: authentication missing or invalid. 403: the caller lacks the rights                                                                                             | 401 is a bad login; 403 is an unreadable answer, on every endpoint                                                       |
| 429 on bulk creates; no number is given                                                                                                                              | see "Pace"                                                                                                               |
| Searches: `{pageNumber, pageSize ≤ 1000, orderBy, advancedFilter{logic, filters[{field, operator, value}]}}` → `{items, totalCount, hasNext}`                        | a list that is not whole is not believed                                                                                 |
| `POST /territories/search`: `id, code, name, level wilaya/commune, parentId, delivery{hasHomeDelivery, hasPickupPoint}`                                              | all pages; wilaya by `code`, commune by name                                                                             |
| `POST /hubs/search`: `id, isPickupPoint, address.districtTerritoryId`                                                                                                | the first desk of the buyer's own commune, else refused (D5407)                                                          |
| `POST /workflows/search`: `isDefault, states[{id, name}]`                                                                                                            | the ids of `commande_recue` and `pret_a_expedier`, by name; never an id from an example                                  |
| `POST /parcels/bulk`: per parcel a tracking number or an error code; 200, 207, 400                                                                                   | every plain create, one parcel or many                                                                                   |
| `amount` 0–150000 DZD, delivery fee included; `externalId` unique; `description` 2–250; `productName` ≤ 100 without a vertical bar; a random `customerId` is allowed | the buyer pays exactly `amount`; long texts are cut; there is no remark field, so the note ends the description          |
| `POST /parcels/exchange` with `originalParcelId` → `{newParcelId}` only                                                                                              | then `GET /parcels/{id}` for the number                                                                                  |
| `PATCH /parcels/{id}/state` `{parcelId, newStateId}`                                                                                                                 | `validate`, after reading all the parcels in one search, so that one that left is never moved back                       |
| `DELETE /parcels/{id}`: 204, 400, 404                                                                                                                                | any 2xx, and a 404 titled `Parcels.NotFound` to the login that made the parcel, are done; another problem of the carrier is a no; any other 404 is unclear |
| `GET /delivery-pricing/rates`: `rates[{toTerritoryId, deliveryPrices[{deliveryType home/pickup-point/return, price}]}]`                                              | wilaya and commune rows apart; `return` is not read                                                                      |
| State names and what they mean: the pages of the state history and the parcel stats                                                                                  | `data/statuses.json`; three have no equal of ours                                                                        |
| Situations (failed attempts): the state history page                                                                                                                 | a status only while the parcel is out for delivery, else a note                                                          |

## Choices

- **Bulk create, even for one parcel.** The single create answers only an id, so a failed second request would leave the parcel open, and its page names no code for a reference that exists. The bulk create answers the tracking number at once and documents `ParcelErrors.DuplicateExternalId`, so a duplicate can never pass for a refusal. Its cost is the pace below.
- **Which codes are a no.** Only the documented ones that say so. `DatabaseError`, `UnexpectedError` and any unknown code leave the parcel "possibly created".
- **A turn back** (`isReturn`) keeps the state and its time, so it counts from the later of the state's and the situation's. A turn undone looks to a search like the parcel before it, so only the webhook `parcel.isReturn.updated` can bring it.
- **Pace.** The docs give no numbers. Third parties report 200 requests a minute per key, 120 for the parcel search, 10 bulk creates, and 600 per 5 minutes per source address. They decide nothing but how slow we are: 10 at once and 50 a minute, and for creates 2 at once and 8 a minute. The limit per address would be shared by all our merchants, and our pace is per account.
- **`unitPrice` is 0.** We know what the parcel collects, not what each product costs. The exchange has no field for the goods to take back or for their value, so neither is sent.
- **Our own label.** The docs only give HTML labels.
- **Volumetric weight.** The carrier bills the larger of the real and the dimensional weight and publishes no divisor. 5000 cm³ per kg is our assumption (`data/systems.json`).

## Webhooks (Z, V)

- `svix-signature` holds one or more `v1,<base64>`: HMAC-SHA-256 of `{svix-id}.{svix-timestamp}.{raw body}` under the base64 part of the `whsec_…` secret. Svix gives no tolerance for the time; ours is 5 minutes.
- Events `parcel.state.updated`, `parcel.state.situation.created`, `parcel.isReturn.updated`; others are ignored. The parcel in `data` has the shape of a search row, so a webhook and a poll of one change give the same event key: the name and time of the state or the situation.

## A real account must confirm

1. The status for a wrong key, an expired key and a wrong `X-Tenant`: the docs do not say it. A 403 is shown to the merchant as "no answer", not as a bad login.
2. **Before the flag opens:** the filter `externalId eq`. The filter and the field are documented, their use together is not. A search that ignored it would throw; one that wrongly found nothing would, after 15 minutes, lead to a second create. `DuplicateExternalId` stops that for a plain parcel. **For an exchange no duplicate guard is documented**, so there this search is all that stands between a lost answer and a second parcel. An exchange the carrier refuses is therefore never "refused" to the merchant but "no answer", and stays open.
3. The filter `trackingNumber eq` joined by `or` for up to 100 parcels, and `or` in lower case (the docs show both).
4. `stockType: none` without a `productId`, and `unitPrice: 0`. The exchange page names only `local` and `warehouse` in its text and uses `none` in its example.
5. The exchange's `isReturned`, which its table requires and its schema forbids (not sent), its `weight` and product sizes, which its table requires (the weight is sent when known), and an exchange that collects 0.
6. `orderBy: ["code asc", "name asc"]` over the pages of territories, and whether every commune name matches one of ours.
7. Whether each desk names its commune. One that does not is never used.
8. Whether a state may be moved from `commande_recue` straight to `pret_a_expedier`, and how a refused move or delete answers: a problem of status 400, 404, 409 or 422 is read as a no.
9. Until which state a parcel can be deleted.
10. The 5000 cm³ per kg.
11. The meaning of `colis_recuperer`, `en_attente_dechange` and `reinjecte_dans_stock` (kept as the carrier's words), and that a return ends in `recupere_par_fournisseur` with `isReturn`.
12. The slugs of the situations; the docs show `ne_repond_pas_1` and give most others by name only.
13. That `lastStateUpdateAt` and `lastSituationUpdateAt` are the same in a webhook and in a search, and in UTC.
14. That the prices per commune win over the wilaya's, and no placeholder price stands where there is no desk.
15. How late a create may still land: 15 minutes are waited, as for Yalidine (D5403).
16. That `GET /parcels/{id}` of a deleted parcel answers a 404 titled `Parcels.NotFound`, as documented for `DELETE`. If not, a deleted parcel goes on being asked for; no real one is lost (issue 715).
