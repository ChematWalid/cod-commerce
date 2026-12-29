# POST /inventory/adjust/:id

Corrects a count, with a reason. Needs `inventory.stock.adjust`.

### Take 2 off the shelf

```http
POST http://127.0.0.1:23100/inventory/adjust/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 397a0f92-e77a-4ea1-b09a-dbec7bfa2362

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-JRhCa9mttf5NlyGv80BvlNiRfog"
date: Tue, 29 Dec 2026 05:13:42 GMT

{
  "id": "263534920612184064",
  "variantId": "73",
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
POST http://127.0.0.1:23100/inventory/adjust/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 397a0f92-e77a-4ea1-b09a-dbec7bfa2362

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-JRhCa9mttf5NlyGv80BvlNiRfog"
date: Tue, 29 Dec 2026 05:13:43 GMT

{
  "id": "263534920612184064",
  "variantId": "73",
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
POST http://127.0.0.1:23100/inventory/adjust/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 397a0f92-e77a-4ea1-b09a-dbec7bfa2362

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Tue, 29 Dec 2026 05:13:43 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### Receive 1 that was already paid for

```http
POST http://127.0.0.1:23100/inventory/adjust/263534922998743040
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 76e64a39-82ec-48f6-9c64-5b285147278c

{
  "delta": 1,
  "reason": "received",
  "isAlreadyPaid": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7d-UKWdiXA3HGmuaQAqzY3UTKVwlzU"
date: Tue, 29 Dec 2026 05:13:43 GMT

{
  "id": "263534922998743040",
  "variantId": "76",
  "onHand": 7,
  "allocated": 0,
  "sellable": 7,
  "damaged": 0,
  "lowQuantity": null,
  "price": 700
}
```

### Already paid for, without receiving anything: 422

```http
POST http://127.0.0.1:23100/inventory/adjust/263534922998743040
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 54e1c24a-a120-4ca2-9325-9019b728b9af

{
  "delta": 1,
  "reason": "correction",
  "isAlreadyPaid": true
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"86-jA5XDQ6cDPJoiQ9cfHaAlbG5ERc"
date: Tue, 29 Dec 2026 05:13:43 GMT

{
  "statusCode": 422,
  "code": "inventory.already-paid-not-received",
  "message": "Only goods you received can be marked as already paid for."
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/adjust/263534918821216256
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 56ae51a8-45c9-48c9-b571-b32519e2f629

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Tue, 29 Dec 2026 05:13:43 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/adjust/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 3cbc5680-6778-441a-82f4-4b38528538a9

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Tue, 29 Dec 2026 05:13:43 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/adjust/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 1234615a-f046-470e-90d9-77d13cb9d48f

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8e-ztWvWqwHID/s+VuG0WVDvPr4Z9w"
date: Tue, 29 Dec 2026 05:13:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T05:13:44.748Z",
  "path": "/inventory/adjust/263534920612184064"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/adjust/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 45613ec1-395b-48e6-baf7-6eb34dca80c1

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-hJzSihiY4pePBy3hIYw5YIZSrzs"
date: Tue, 29 Dec 2026 05:13:45 GMT

{
  "id": "263534920612184064",
  "variantId": "73"
}
```

