# POST /inventory/adjust/:id

Corrects a count, with a reason. Needs `inventory.stock.adjust`.

### Take 2 off the shelf

```http
POST http://127.0.0.1:23100/inventory/adjust/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0734c6be-7f27-451c-b936-652410e0bfc5

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-vS8HZ1ZsE3L1I0+mdTAFJaSsYaw"
date: Fri, 01 Jan 2027 12:46:27 GMT

{
  "id": "264736020732317696",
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
POST http://127.0.0.1:23100/inventory/adjust/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0734c6be-7f27-451c-b936-652410e0bfc5

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-vS8HZ1ZsE3L1I0+mdTAFJaSsYaw"
date: Fri, 01 Jan 2027 12:46:27 GMT

{
  "id": "264736020732317696",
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
POST http://127.0.0.1:23100/inventory/adjust/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0734c6be-7f27-451c-b936-652410e0bfc5

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Fri, 01 Jan 2027 12:46:27 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### Receive 1 that was already paid for

```http
POST http://127.0.0.1:23100/inventory/adjust/264736022514896896
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 3001a288-d103-409c-a09b-95d3f8b9a04b

{
  "delta": 1,
  "reason": "received",
  "isAlreadyPaid": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7d-tUKRVahRro1zcWYWwhEusRtIg/M"
date: Fri, 01 Jan 2027 12:46:27 GMT

{
  "id": "264736022514896896",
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
POST http://127.0.0.1:23100/inventory/adjust/264736022514896896
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 42c4d034-9f0f-4bbf-8ae0-b29d5df19b63

{
  "delta": 1,
  "reason": "correction",
  "isAlreadyPaid": true
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"86-jA5XDQ6cDPJoiQ9cfHaAlbG5ERc"
date: Fri, 01 Jan 2027 12:46:27 GMT

{
  "statusCode": 422,
  "code": "inventory.already-paid-not-received",
  "message": "Only goods you received can be marked as already paid for."
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/adjust/264736019432083456
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 1ed40572-2282-4e5f-94fa-ba3b6250bdff

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Fri, 01 Jan 2027 12:46:27 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/adjust/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 29db64c2-071b-4d77-8509-8cb114d68a71

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Fri, 01 Jan 2027 12:46:27 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/adjust/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 6c24e6e1-4019-47d2-a74c-96d36d6ac502

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8e-0dGMtv3RYZ7oWSdeXe7cuVEP6hw"
date: Fri, 01 Jan 2027 12:46:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T12:46:28.671Z",
  "path": "/inventory/adjust/264736020732317696"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/adjust/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 438cb706-0ef9-44be-a2f0-d1e3bab4cff0

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-WpDg+fSYGRtNVsVvZKJJVnaug40"
date: Fri, 01 Jan 2027 12:46:29 GMT

{
  "id": "264736020732317696",
  "variantId": "73"
}
```

