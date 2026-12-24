# Elogistia API: sources

Read 2026-12-24 from ["Documentation Elogistia API"](https://documenter.getpostman.com/view/21600448/2s8YzP14j2). **It is very probably official, not proven:** it speaks as the company ("generate a apiKey from your Elogistia account") and is kept up to date, but no page of elogistia.com links to it. The adapter is `experimental` and stays behind the platform flag `experimental-carriers.enabled` (off) until a real account confirms it. No request was ever sent to the carrier; every fixture is synthetic.

## What the adapter relies on

| Fact | Used for |
| --- | --- |
| `https://api.elogistia.com`, the key in the query as `apiKey` or `key`, by endpoint | every request; the key must never reach a log |
| 100 requests a minute; per key, account or IP is not said | our own pace, per account |
| `POST /insertCommande/`, one parcel a request, all in the query; the number is the value of `success` | create |
| `GET /updateOrdersStatus/` with `status=2` cancels, asked only after `getManyTracking` shows no pickup; `GET /getOrders/?tracking=` gives `Status` | cancel |
| `GET /getManyTracking/`, numbers joined by commas; no maximum is given, we send 10 | statuses |
| `getMunicipalities`, `getAgences` (no desk id), `getShippingCost` (per wilaya) | places and prices |
| `GET /printBordereau_10x15/`; the format of the answer is not said | labels |

## Unofficial, from [dz-delivery](https://github.com/developing-off/dz-delivery/blob/HEAD/docs/PROVIDERS.md)

A bad key gets 401. A missing parameter gets 400 `{"error":"Missing parameter: …"}` before anything is made. A parcel without a log gets 404. `mail` must be sent.

## A real account must confirm, before the flag is opened

1. **Money, first of all:** the buyer pays `price` and nothing more when `fraisDeLivraison` is 0. The documents do not say, third parties disagree, and the documented create answer shows a fee. The carrier's label or statement may show no delivery fee.
2. A new parcel is picked up without another step; it may start as `Brouillon`.
3. An empty `mail` is accepted, and no `poids` is needed.
4. Up to which stage `status=2` really stops a parcel. If it only relabels one already collected, sending the order again makes a second real parcel.
5. The label is a PDF.
6. The status texts, `Retour`, `Retour reçu`, `Partiel` and `Partiel remis` above all; times are local (`+01:00`).
7. A `stopdesk` price of `0`: we take the home price.
8. Errors, and the answer over the rate limit.

There is no lookup by our reference: an unanswered create is settled by the merchant.
