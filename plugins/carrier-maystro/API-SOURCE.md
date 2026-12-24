# Maystro Delivery API: source

Read 2026-12-24. **One source only: the official public documentation**, `https://maystro.gitbook.io/maystro-delivery-documentation` (pages dated 2022-09 to 2024-01). Third-party code decides nothing here: where the documentation is silent, the adapter lacks the capability or refuses the parcel with a fixed code. No Maystro API was called. The adapter is `experimental`, so it stays behind `experimental-carriers.enabled` (off) until a real account confirms the points below.

## A real account must confirm

1. **Which API is current.** Two third-party sources describe a newer API on `orders-management.maystro-delivery.com`, which the official documentation does not mention. Ask Maystro (`developer@maystro-delivery.com`) which one to use before anything else.
2. The header `Authorization: Token <token>` is written out for the order create only; the other pages say "User or Store Token". It is sent everywhere.
3. A wrong token gets a 401 from the wilaya list. The page of that list documents no 401; the product pages do. Until it is seen, a wrong token could pass the credential check.
4. A 400 from the order create means that no order was made. The page documents its 201 only.
5. The store id: no page says how to read it. The form asks for it, else it is taken from the account's first product; with neither, no parcel is sent (`carrier-store-unknown`).
6. Statuses have names and two flow diagrams, but no written meaning. `PENDING` (11), `OUT_OF_STOCK` (12), `ASSIGNED` (22) and `NOT_RECEIVED` (53) are shown as the carrier wrote them and move nothing. `ABORTED` (50) counts as goods coming back only after `SHIPPED` (31).
7. Which statuses still allow a cancel, and what abort reason 21, the only one shown, means.
8. The label page leaves the body of the v2 (UUID) endpoint blank; `orders_ids` is taken from v1 with the order's id. What it answers for an unknown id is not said.
9. The phone format: `+213…`, as in the example of the order create.
10. Rate limits: none documented. We send 5 requests at once and 1 a second per account, on both hosts together.
11. How late a create may still land, and whether `external_order_id` is unique: nothing is said, so neither is relied on.
12. Whether an order is refused when its product was deleted at Maystro, or belongs to another store after the account's token was changed. The stored product id would then have to be forgotten by hand.

## What the adapter relies on

Hosts: `B` = `https://backend.maystro-delivery.com/api`, `O` = `https://b.maystro-delivery.com/api` (`data/systems.json`). The documentation puts the order create and the order history on `O`.

| Fact | How it is used |
| --- | --- |
| `GET B/shared/wilayas/?language=&country=` → `[[id, name]]`; country 1 is Algeria | credential check; the id is our wilaya number |
| `GET B/shared/communes/?wilaya=` → `[{id, wilaya, name, postcode, zone}]` | matched by name; none or two is refused |
| `GET B/stores/delivery_price/?commune=&express=&delivery_type=` → `{delivery_price}`, 404 = no price for that type | a desk parcel is refused where there is none |
| `POST O/stores/orders/` → 201 `{id, display_id, …}` | `id` is the parcel's id, `display_id` its tracking number |
| `product_price` is the total with the delivery in the request, and without it in the answer | the amount to collect is sent; the answer's is never compared |
| `delivery_type` 1 home, 2 stop desk; `source` always 4 | yes |
| `products[]` of `{product_id (UUID), quantity, logistical_description}` | a product per variant, made first |
| `GET B/stores/product` → `{list: {results: [{store, …}]}}`; `POST B/stores/product/` `{store_id, logistical_description}` → 201 `{id, …}` | the id is kept per account and variant (`carrier_product`). The optional `product_id` is not sent: a duplicate is a 400, which would block a retry |
| `PATCH B/shared/status/{id}/` `{status: 50, abort_reason: 21}` → `{order_id, new_status, old_status}`, 401, 404 | cancelled only when `new_status` is 50 |
| `GET O/stores/history_order/{id}` → `[{status, created_at, comment}]`; `created_at` has an offset | polled; `comment` is unexplained and not used |
| `POST B/delivery/starter/v2/starter_bordureau/` → a PDF | one order a call; `all_created`, which prints every order, is never sent |
| 401 = missing or invalid token | the account is marked refused |

## Not offered

- **Webhooks:** documented without any signature, so none could be trusted. Statuses are polled.
- **Lookup by our reference:** no filter on `external_order_id` is documented. A create without a clear answer ends as "no answer", and a person checks at Maystro before dispatching again.
- **Prices:** one request per commune and mode, some 3,000 for one sync.
- **Exchanges:** the answers have fields for them; no page says how to make one.
