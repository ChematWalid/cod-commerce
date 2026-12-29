# POST /inventory/batch

Starts counting variants, or receives more of a counted one. Needs `inventory.stock.add`; a price also `inventory.buy-prices.edit`, a low level also `inventory.low-stock.edit`.

### Start counting two variants

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 335b9e28-06c9-4f9d-a376-95021cc8bde5

{
  "inventories": [
    {
      "variantId": "69",
      "quantity": 5,
      "price": 900,
      "lowQuantity": 2
    },
    {
      "variantId": "70",
      "quantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-/JI9y5GKaLGK2I10gEaH2/xjN/8"
date: Tue, 29 Dec 2026 00:49:25 GMT

{
  "items": [
    {
      "id": "263468417133056000",
      "variantId": "69",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "263468417254690816",
      "variantId": "70",
      "onHand": 0,
      "allocated": 0,
      "sellable": 0,
      "damaged": 0,
      "lowQuantity": null,
      "price": null
    }
  ]
}
```

### The same Idempotency-Key and body again: counted once

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 335b9e28-06c9-4f9d-a376-95021cc8bde5

{
  "inventories": [
    {
      "variantId": "69",
      "quantity": 5,
      "price": 900,
      "lowQuantity": 2
    },
    {
      "variantId": "70",
      "quantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-/JI9y5GKaLGK2I10gEaH2/xjN/8"
date: Tue, 29 Dec 2026 00:49:25 GMT

{
  "items": [
    {
      "id": "263468417133056000",
      "variantId": "69",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "263468417254690816",
      "variantId": "70",
      "onHand": 0,
      "allocated": 0,
      "sellable": 0,
      "damaged": 0,
      "lowQuantity": null,
      "price": null
    }
  ]
}
```

### The same key with another body: 422

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 335b9e28-06c9-4f9d-a376-95021cc8bde5

{
  "inventories": [
    {
      "variantId": "69",
      "quantity": 6
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Tue, 29 Dec 2026 00:49:26 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### A pack has no stock of its own: 422, the products in it are named

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 673d8215-5ded-4ce6-91fd-86f0bcc4b151

{
  "inventories": [
    {
      "variantId": "74",
      "quantity": 1
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"df-P+T0G2Ow7SF+mNpsiu439F9sml8"
date: Tue, 29 Dec 2026 00:49:26 GMT

{
  "statusCode": 422,
  "code": "inventory.pack-not-counted",
  "message": "A pack has no stock of its own. Count the products in it.",
  "products": [
    {
      "productId": "42",
      "name": "Synthetic cap"
    },
    {
      "productId": "41",
      "name": "Synthetic shirt"
    }
  ]
}
```

### Goods already paid for: the price is kept, no wallet pays

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 1ed8c363-5e4a-4894-b4b0-f36475369f4e

{
  "inventories": [
    {
      "variantId": "72",
      "quantity": 4,
      "price": 700
    }
  ],
  "isAlreadyPaid": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"89-qA2Sayozw2zGtlS1+2NGIb1KGiA"
date: Tue, 29 Dec 2026 00:49:26 GMT

{
  "items": [
    {
      "id": "263468419880325120",
      "variantId": "72",
      "onHand": 4,
      "allocated": 0,
      "sellable": 4,
      "damaged": 0,
      "lowQuantity": null,
      "price": 700
    }
  ]
}
```

### Another business names the variant: 404

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: ac12ebb4-2482-427b-866e-acef72e49136

{
  "inventories": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Tue, 29 Dec 2026 00:49:26 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 6767e5c7-33e9-4af2-a8d3-3ce9f8b0ced5

{
  "inventories": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7a-TxTgGyWAYmmwflHA2gHdm4R34S4"
date: Tue, 29 Dec 2026 00:49:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T00:49:29.398Z",
  "path": "/inventory/batch"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: fd12781d-f59c-47af-99e6-4bfe9228a4a3

{
  "inventories": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"38-RM3MjvOhwcxjGTskdxkkAbYk2Wg"
date: Tue, 29 Dec 2026 00:49:30 GMT

{
  "items": [
    {
      "id": "263468417133056000",
      "variantId": "69"
    }
  ]
}
```

