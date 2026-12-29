# POST /inventory/add/:id

Receives more units of a counted item. Needs `inventory.stock.add`.

### Receive 3

```http
POST http://127.0.0.1:23100/inventory/add/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 2cbf8a46-9191-494c-a53d-8488e20374e2

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-QdiWXw0Rqc1c7MoLGnso3bTDls0"
date: Tue, 29 Dec 2026 05:13:42 GMT

{
  "id": "263534920612184064",
  "variantId": "73",
  "onHand": 8,
  "allocated": 0,
  "sellable": 8,
  "damaged": 0,
  "lowQuantity": 2,
  "price": 900
}
```

### The same Idempotency-Key and body again: counted once

```http
POST http://127.0.0.1:23100/inventory/add/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 2cbf8a46-9191-494c-a53d-8488e20374e2

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-QdiWXw0Rqc1c7MoLGnso3bTDls0"
date: Tue, 29 Dec 2026 05:13:42 GMT

{
  "id": "263534920612184064",
  "variantId": "73",
  "onHand": 8,
  "allocated": 0,
  "sellable": 8,
  "damaged": 0,
  "lowQuantity": 2,
  "price": 900
}
```

### The same key with another body: 422

```http
POST http://127.0.0.1:23100/inventory/add/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 2cbf8a46-9191-494c-a53d-8488e20374e2

{
  "quantity": 4
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Tue, 29 Dec 2026 05:13:42 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### Receive 2 that were already paid for, at the saved price

```http
POST http://127.0.0.1:23100/inventory/add/263534922998743040
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 95f94c42-02ba-440b-b10e-43c5cbe086b4

{
  "quantity": 2,
  "isAlreadyPaid": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7d-gsrtarncP45I/tYMbwWdXZnSDgQ"
date: Tue, 29 Dec 2026 05:13:42 GMT

{
  "id": "263534922998743040",
  "variantId": "76",
  "onHand": 6,
  "allocated": 0,
  "sellable": 6,
  "damaged": 0,
  "lowQuantity": null,
  "price": 700
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/add/263534918821216256
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: ddbc1838-e09a-433d-b1f9-a0b6743897ea

{
  "quantity": 1
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Tue, 29 Dec 2026 05:13:42 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/add/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: dc84ab66-c968-4733-ac9f-5ac693b7acdd

{
  "quantity": 1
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
POST http://127.0.0.1:23100/inventory/add/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: c59f71cf-3c86-4cb4-9bed-bf4444a3ec52

{
  "quantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8b-rp0GdBcduWr8gljGPTcsMrszyZ4"
date: Tue, 29 Dec 2026 05:13:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T05:13:44.700Z",
  "path": "/inventory/add/263534920612184064"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/add/263534920612184064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 1b9923b5-70a7-44ed-abb4-965647756e1f

{
  "quantity": 1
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

