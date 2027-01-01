# POST /inventory/adjust/:id

Corrects a count, with a reason. Needs `inventory.stock.adjust`.

### Take 2 off the shelf

```http
POST http://127.0.0.1:23100/inventory/adjust/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a4e3e651-57e3-4730-8b4c-37c960003d00

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-P7eDjK/DiMGStz5dJYp3hqCodkQ"
date: Tue, 29 Dec 2026 12:14:23 GMT

{
  "id": "263640785369436160",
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
POST http://127.0.0.1:23100/inventory/adjust/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a4e3e651-57e3-4730-8b4c-37c960003d00

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-P7eDjK/DiMGStz5dJYp3hqCodkQ"
date: Tue, 29 Dec 2026 12:14:23 GMT

{
  "id": "263640785369436160",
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
POST http://127.0.0.1:23100/inventory/adjust/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a4e3e651-57e3-4730-8b4c-37c960003d00

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Tue, 29 Dec 2026 12:14:23 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### Receive 1 that was already paid for

```http
POST http://127.0.0.1:23100/inventory/adjust/263640787932155904
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: ecbb4157-c35e-4fae-b0fb-d349a422e4a5

{
  "delta": 1,
  "reason": "received",
  "isAlreadyPaid": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7d-RSBY38W+7qDsZjSWEVpngNDjSxY"
date: Tue, 29 Dec 2026 12:14:23 GMT

{
  "id": "263640787932155904",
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
POST http://127.0.0.1:23100/inventory/adjust/263640787932155904
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 3c57d642-b3ae-43cd-879b-65a8d06bd6f0

{
  "delta": 1,
  "reason": "correction",
  "isAlreadyPaid": true
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"86-jA5XDQ6cDPJoiQ9cfHaAlbG5ERc"
date: Tue, 29 Dec 2026 12:14:23 GMT

{
  "statusCode": 422,
  "code": "inventory.already-paid-not-received",
  "message": "Only goods you received can be marked as already paid for."
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/adjust/263640783490387968
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e52e072a-36ca-43c7-915d-5ac697ef4897

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Tue, 29 Dec 2026 12:14:23 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/adjust/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0d0d5cbb-4da5-4f1f-80f9-643258b9fbee

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Tue, 29 Dec 2026 12:14:23 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/adjust/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 5d3f82d5-5fec-47c2-87da-6f57c28f056c

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8e-+MmDeD+l6ycRTOYGogN5vTH4g2s"
date: Tue, 29 Dec 2026 12:14:24 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T12:14:24.902Z",
  "path": "/inventory/adjust/263640785369436160"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/adjust/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: ff664cb8-e78d-46c3-b94c-c00fe7fa5e38

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-G3nWcRQKncPFBygTo6hdY8SqPew"
date: Tue, 29 Dec 2026 12:14:26 GMT

{
  "id": "263640785369436160",
  "variantId": "73"
}
```

