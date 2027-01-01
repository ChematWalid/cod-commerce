# POST /inventory/batch

Starts counting variants, or receives more of a counted one. Needs `inventory.stock.add`; a price also `inventory.buy-prices.edit`, a low level also `inventory.low-stock.edit`.

### Start counting two variants

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 25fed342-8e3a-4d5b-b7b1-4d1ec5dca271

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 5,
      "price": 900,
      "lowQuantity": 2
    },
    {
      "variantId": "74",
      "quantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-Wr7/qFCeAuKG9xTA/seQImYw6pg"
date: Tue, 29 Dec 2026 12:14:21 GMT

{
  "items": [
    {
      "id": "263640785369436160",
      "variantId": "73",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "263640785491070976",
      "variantId": "74",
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
Idempotency-Key: 25fed342-8e3a-4d5b-b7b1-4d1ec5dca271

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 5,
      "price": 900,
      "lowQuantity": 2
    },
    {
      "variantId": "74",
      "quantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-Wr7/qFCeAuKG9xTA/seQImYw6pg"
date: Tue, 29 Dec 2026 12:14:21 GMT

{
  "items": [
    {
      "id": "263640785369436160",
      "variantId": "73",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "263640785491070976",
      "variantId": "74",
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
Idempotency-Key: 25fed342-8e3a-4d5b-b7b1-4d1ec5dca271

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 6
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Tue, 29 Dec 2026 12:14:21 GMT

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
Idempotency-Key: 7fae228b-8952-4929-a962-0b1e36b2cb09

{
  "inventories": [
    {
      "variantId": "78",
      "quantity": 1
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"df-TLXVqg96RG/uMKbd+I2ztiRccTI"
date: Tue, 29 Dec 2026 12:14:21 GMT

{
  "statusCode": 422,
  "code": "inventory.pack-not-counted",
  "message": "A pack has no stock of its own. Count the products in it.",
  "products": [
    {
      "productId": "46",
      "name": "Synthetic cap"
    },
    {
      "productId": "45",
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
Idempotency-Key: 5f43115b-9d16-403c-9ed8-60ff4cfdd296

{
  "inventories": [
    {
      "variantId": "76",
      "quantity": 4,
      "price": 700
    }
  ],
  "isAlreadyPaid": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"89-oyGJ3gky6ijvak24hPEfBLTBG/k"
date: Tue, 29 Dec 2026 12:14:22 GMT

{
  "items": [
    {
      "id": "263640787932155904",
      "variantId": "76",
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
Idempotency-Key: d289075c-accb-45fa-ad79-711d1e7ee94b

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 1
    }
  ]
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Tue, 29 Dec 2026 12:14:22 GMT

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
Idempotency-Key: 55b4ff73-d25a-4b39-af75-2f5952568178

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 1
    }
  ]
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7a-/cCQxEQIVFCbjKOFvwxuLjGZVhc"
date: Tue, 29 Dec 2026 12:14:24 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T12:14:24.810Z",
  "path": "/inventory/batch"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a3ba62ef-775f-44d6-b0f3-07726e4e4e19

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"38-IUCwISTLqAhLv10nGVjWkdmBiA8"
date: Tue, 29 Dec 2026 12:14:25 GMT

{
  "items": [
    {
      "id": "263640785369436160",
      "variantId": "73"
    }
  ]
}
```

