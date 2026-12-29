# POST /inventory/batch

Starts counting variants, or receives more of a counted one. Needs `inventory.stock.add`; a price also `inventory.buy-prices.edit`, a low level also `inventory.low-stock.edit`.

### Start counting two variants

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 3280ae96-59cd-40fa-a05e-70b4980c3078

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
etag: W/"105-khJKDmTV4Sk2TDsHd+ROgodBJ2U"
date: Tue, 29 Dec 2026 05:13:41 GMT

{
  "items": [
    {
      "id": "263534920612184064",
      "variantId": "73",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "263534920700264448",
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
Idempotency-Key: 3280ae96-59cd-40fa-a05e-70b4980c3078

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
etag: W/"105-khJKDmTV4Sk2TDsHd+ROgodBJ2U"
date: Tue, 29 Dec 2026 05:13:41 GMT

{
  "items": [
    {
      "id": "263534920612184064",
      "variantId": "73",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "263534920700264448",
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
Idempotency-Key: 3280ae96-59cd-40fa-a05e-70b4980c3078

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
date: Tue, 29 Dec 2026 05:13:41 GMT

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
Idempotency-Key: 79bb4146-1c19-44ab-959f-9da4315fd53f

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
date: Tue, 29 Dec 2026 05:13:41 GMT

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
Idempotency-Key: 2730d2da-18c4-4403-ad31-7ccd827511c6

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
etag: W/"89-+IyGTYlPPbL43I9hobIINihlyPU"
date: Tue, 29 Dec 2026 05:13:41 GMT

{
  "items": [
    {
      "id": "263534922998743040",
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
Idempotency-Key: 74a01611-a745-4e5c-8d3b-b7b09f5c0562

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
date: Tue, 29 Dec 2026 05:13:42 GMT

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
Idempotency-Key: 6e380f25-3888-437b-9e90-c9883d1ea33d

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
etag: W/"7a-gow+mbG7KLekw0hue89lFhwclfU"
date: Tue, 29 Dec 2026 05:13:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T05:13:44.651Z",
  "path": "/inventory/batch"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a336acbb-4a02-4f04-af13-30a925c97beb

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
etag: W/"38-3hRqbOJImvBjMs75mga9pPVhASQ"
date: Tue, 29 Dec 2026 05:13:45 GMT

{
  "items": [
    {
      "id": "263534920612184064",
      "variantId": "73"
    }
  ]
}
```

