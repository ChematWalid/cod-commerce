# POST /inventory/adjust/:id

Corrects a count, with a reason. Needs `inventory.stock.adjust`.

### Take 2 off the shelf

```http
POST http://127.0.0.1:23100/inventory/adjust/263468417133056000
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 9d2e67dd-dcb9-4e15-82e5-d29ce45c2dfb

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-5iw9HPofAOYvqCErIBGm+xXGnT8"
date: Tue, 29 Dec 2026 00:49:27 GMT

{
  "id": "263468417133056000",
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
POST http://127.0.0.1:23100/inventory/adjust/263468417133056000
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 9d2e67dd-dcb9-4e15-82e5-d29ce45c2dfb

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-5iw9HPofAOYvqCErIBGm+xXGnT8"
date: Tue, 29 Dec 2026 00:49:27 GMT

{
  "id": "263468417133056000",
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
POST http://127.0.0.1:23100/inventory/adjust/263468417133056000
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 9d2e67dd-dcb9-4e15-82e5-d29ce45c2dfb

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Tue, 29 Dec 2026 00:49:27 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### Receive 1 that was already paid for

```http
POST http://127.0.0.1:23100/inventory/adjust/263468419880325120
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d4c05c4a-322c-406a-9cf6-c6ef919bb277

{
  "delta": 1,
  "reason": "received",
  "isAlreadyPaid": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7d-iw7O2/VPGUtQomedQdC80ZTR0/k"
date: Tue, 29 Dec 2026 00:49:27 GMT

{
  "id": "263468419880325120",
  "variantId": "72",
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
POST http://127.0.0.1:23100/inventory/adjust/263468419880325120
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 4c3984cf-b19f-48e1-abcc-0d94c5e72bae

{
  "delta": 1,
  "reason": "correction",
  "isAlreadyPaid": true
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"86-jA5XDQ6cDPJoiQ9cfHaAlbG5ERc"
date: Tue, 29 Dec 2026 00:49:27 GMT

{
  "statusCode": 422,
  "code": "inventory.already-paid-not-received",
  "message": "Only goods you received can be marked as already paid for."
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/adjust/263468415174316032
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 3bedb065-ffe2-49fd-a90c-6aeaadfa3915

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Tue, 29 Dec 2026 00:49:27 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/adjust/263468417133056000
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 2dc115cf-e50e-4249-a169-bf0aa292182b

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Tue, 29 Dec 2026 00:49:28 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/adjust/263468417133056000
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 27a3808c-c108-4a68-b857-bbe47c008b84

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8e-y291FxJHsZTzwPiK+kELL1upA9o"
date: Tue, 29 Dec 2026 00:49:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T00:49:29.515Z",
  "path": "/inventory/adjust/263468417133056000"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/adjust/263468417133056000
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 44dfa1be-401d-440d-b758-18fc80531b8b

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-JiTFr/6XK6CO0FAp6HfsnfdEG+Y"
date: Tue, 29 Dec 2026 00:49:30 GMT

{
  "id": "263468417133056000",
  "variantId": "69"
}
```

