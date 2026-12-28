# POST /inventory/batch

Starts counting variants, or receives more of a counted one. Needs `inventory.stock.add`; a price also `inventory.buy-prices.edit`, a low level also `inventory.low-stock.edit`.

### Start counting two variants

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 96bef00b-03d1-408d-a269-c23a764c751f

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
etag: W/"105-PPoc4ViaLvAuIgc3/ck3S/yaXAM"
date: Mon, 28 Dec 2026 02:24:11 GMT

{
  "items": [
    {
      "id": "263129878218412032",
      "variantId": "69",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "263129878264549376",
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
Idempotency-Key: 96bef00b-03d1-408d-a269-c23a764c751f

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
etag: W/"105-PPoc4ViaLvAuIgc3/ck3S/yaXAM"
date: Mon, 28 Dec 2026 02:24:11 GMT

{
  "items": [
    {
      "id": "263129878218412032",
      "variantId": "69",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "263129878264549376",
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
Idempotency-Key: 96bef00b-03d1-408d-a269-c23a764c751f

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
date: Mon, 28 Dec 2026 02:24:11 GMT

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
Idempotency-Key: f1b45ddc-cc39-4a99-8ad7-41868b5aeaec

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 1
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"df-P+T0G2Ow7SF+mNpsiu439F9sml8"
date: Mon, 28 Dec 2026 02:24:11 GMT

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

### Another business names the variant: 404

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e249ff7c-aed0-44e7-918b-4855918339c9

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
date: Mon, 28 Dec 2026 02:24:11 GMT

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
Idempotency-Key: 090835e8-66cc-414e-8780-37a59cc84520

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
etag: W/"7a-FE3tn+2fxurTP7anAfVAH3AhgjE"
date: Mon, 28 Dec 2026 02:24:13 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T02:24:13.438Z",
  "path": "/inventory/batch"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 350a48a4-6b44-45f2-bdf4-348330a55af1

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
etag: W/"38-iWXJwV9zbydPw7y5rGTZnNORHz4"
date: Mon, 28 Dec 2026 02:24:14 GMT

{
  "items": [
    {
      "id": "263129878218412032",
      "variantId": "69"
    }
  ]
}
```

