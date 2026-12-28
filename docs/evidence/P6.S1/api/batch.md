# POST /inventory/batch

Starts counting variants, or receives more of a counted one. Needs `inventory.stock.add`; a price also `inventory.buy-prices.edit`, a low level also `inventory.low-stock.edit`.

### Start counting two variants

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: dacca92b-a240-4aa5-a4b3-3d8c24cba0b2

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
etag: W/"105-ZgO3hM2RpBuIqNX7FuzovjQJz9M"
date: Mon, 28 Dec 2026 13:50:38 GMT

{
  "items": [
    {
      "id": "263302628950147072",
      "variantId": "69",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "263302629038227456",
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
Idempotency-Key: dacca92b-a240-4aa5-a4b3-3d8c24cba0b2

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
etag: W/"105-ZgO3hM2RpBuIqNX7FuzovjQJz9M"
date: Mon, 28 Dec 2026 13:50:38 GMT

{
  "items": [
    {
      "id": "263302628950147072",
      "variantId": "69",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "263302629038227456",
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
Idempotency-Key: dacca92b-a240-4aa5-a4b3-3d8c24cba0b2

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
date: Mon, 28 Dec 2026 13:50:38 GMT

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
Idempotency-Key: 9c2d1963-aeb3-49f6-b1c7-0144852267f9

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
date: Mon, 28 Dec 2026 13:50:39 GMT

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
Idempotency-Key: 6d579c37-6f47-49c9-be13-005c3cf65d56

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
date: Mon, 28 Dec 2026 13:50:39 GMT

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
Idempotency-Key: 4c2e48b9-346c-4308-9d3d-f4ec1ba91ff9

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
etag: W/"7a-tnNr8O/KRKbbjXhVJT/SBgcB5i8"
date: Mon, 28 Dec 2026 13:50:41 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T13:50:41.535Z",
  "path": "/inventory/batch"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 29898044-4769-4cdd-a7a3-a1e06180c932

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
etag: W/"38-+LczyhSx4sKgrTnl4uG6qMRmG94"
date: Mon, 28 Dec 2026 13:50:42 GMT

{
  "items": [
    {
      "id": "263302628950147072",
      "variantId": "69"
    }
  ]
}
```

