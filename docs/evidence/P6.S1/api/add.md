# POST /inventory/add/:id

Receives more units of a counted item. Needs `inventory.stock.add`.

### Receive 3

```http
POST http://127.0.0.1:23100/inventory/add/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: dff08fd8-9187-43e8-8628-3092c0a784b2

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-l+I+NuAJjWbWNGgW1Pp01cyE7lg"
date: Fri, 01 Jan 2027 12:46:26 GMT

{
  "id": "264736020732317696",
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
POST http://127.0.0.1:23100/inventory/add/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: dff08fd8-9187-43e8-8628-3092c0a784b2

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-l+I+NuAJjWbWNGgW1Pp01cyE7lg"
date: Fri, 01 Jan 2027 12:46:26 GMT

{
  "id": "264736020732317696",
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
POST http://127.0.0.1:23100/inventory/add/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: dff08fd8-9187-43e8-8628-3092c0a784b2

{
  "quantity": 4
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Fri, 01 Jan 2027 12:46:26 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### Receive 2 that were already paid for, at the saved price

```http
POST http://127.0.0.1:23100/inventory/add/264736022514896896
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 7c4eb06e-0323-44ff-8548-ed49ed82a2bb

{
  "quantity": 2,
  "isAlreadyPaid": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7d-EimvYTLNVlCmmy0x5SIvGPq3ccw"
date: Fri, 01 Jan 2027 12:46:26 GMT

{
  "id": "264736022514896896",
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
POST http://127.0.0.1:23100/inventory/add/264736019432083456
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: b5646f21-6be9-4ecf-84a1-af55e541b0a3

{
  "quantity": 1
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Fri, 01 Jan 2027 12:46:26 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/add/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: dcb8b68d-90b9-4985-878f-9898eafd40c0

{
  "quantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Fri, 01 Jan 2027 12:46:26 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/add/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 04f69d4e-68cb-4a8c-8757-1655fbf11b4b

{
  "quantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8b-wRYOJ2YnvdoTsomlA0Gd1k6nUSA"
date: Fri, 01 Jan 2027 12:46:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T12:46:28.631Z",
  "path": "/inventory/add/264736020732317696"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/add/264736020732317696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d4ad8aba-a65e-48ba-90b0-4e4df1b3b4e5

{
  "quantity": 1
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

