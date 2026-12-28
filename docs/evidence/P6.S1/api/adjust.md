# POST /inventory/adjust/:id

Corrects a count, with a reason. Needs `inventory.stock.adjust`.

### Take 2 off the shelf

```http
POST http://127.0.0.1:23100/inventory/adjust/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: fcffdde1-5f32-4b65-90ef-d457320cc011

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-ydh5Qc7WpzvXkEg8Of0kwILVP7I"
date: Mon, 28 Dec 2026 10:01:02 GMT

{
  "id": "263244843080220672",
  "variantId": "69",
  "onHand": 6,
  "allocated": 0,
  "sellable": 6,
  "damaged": 0,
  "lowQuantity": 2,
  "price": 900
}
```

### The same Idempotency-Key and body again: counted once

```http
POST http://127.0.0.1:23100/inventory/adjust/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: fcffdde1-5f32-4b65-90ef-d457320cc011

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-ydh5Qc7WpzvXkEg8Of0kwILVP7I"
date: Mon, 28 Dec 2026 10:01:02 GMT

{
  "id": "263244843080220672",
  "variantId": "69",
  "onHand": 6,
  "allocated": 0,
  "sellable": 6,
  "damaged": 0,
  "lowQuantity": 2,
  "price": 900
}
```

### The same key with another body: 422

```http
POST http://127.0.0.1:23100/inventory/adjust/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: fcffdde1-5f32-4b65-90ef-d457320cc011

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Mon, 28 Dec 2026 10:01:03 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/adjust/263244841255698432
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 4d0b691b-42df-4485-b281-0918e313f7a9

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Mon, 28 Dec 2026 10:01:03 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/adjust/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: c7c4665d-9b46-4ec5-a17e-62fb528ec38c

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Mon, 28 Dec 2026 10:01:03 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/adjust/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 29e9f730-193f-4fe1-8316-9be87a917552

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8e-+sLuEwSas8PwXioYedwX7XokXNk"
date: Mon, 28 Dec 2026 10:01:04 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T10:01:04.603Z",
  "path": "/inventory/adjust/263244843080220672"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/adjust/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: b0bfd804-7986-47f5-b28d-aedc2fe3ab4e

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-KPg5y+OyG38JVZslocEVUhXBeXw"
date: Mon, 28 Dec 2026 10:01:05 GMT

{
  "id": "263244843080220672",
  "variantId": "69"
}
```

