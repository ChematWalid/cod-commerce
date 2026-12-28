# POST /inventory/adjust/:id

Corrects a count, with a reason. Needs `inventory.stock.adjust`.

### Take 2 off the shelf

```http
POST http://127.0.0.1:23100/inventory/adjust/263327327012786176
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 35d4d260-427b-4c35-bcef-8aead3a0a8d1

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-e7I2PQPYXlYrDk1eTF9Coap80qA"
date: Mon, 28 Dec 2026 15:28:48 GMT

{
  "id": "263327327012786176",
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
POST http://127.0.0.1:23100/inventory/adjust/263327327012786176
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 35d4d260-427b-4c35-bcef-8aead3a0a8d1

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-e7I2PQPYXlYrDk1eTF9Coap80qA"
date: Mon, 28 Dec 2026 15:28:48 GMT

{
  "id": "263327327012786176",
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
POST http://127.0.0.1:23100/inventory/adjust/263327327012786176
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 35d4d260-427b-4c35-bcef-8aead3a0a8d1

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Mon, 28 Dec 2026 15:28:48 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/adjust/263327325184069632
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a05f9dd7-c0f7-4a7f-ae98-d6a05fdc0a2b

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Mon, 28 Dec 2026 15:28:48 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/adjust/263327327012786176
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 439e9a17-be60-4f4b-bcc1-4fea6283b2c6

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Mon, 28 Dec 2026 15:28:48 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/adjust/263327327012786176
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a7225c5b-3a1f-4021-a7c4-3d24e4a58ac1

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8e-ss3rZGHVAjWboEVGMQk324L8LRU"
date: Mon, 28 Dec 2026 15:28:50 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T15:28:50.069Z",
  "path": "/inventory/adjust/263327327012786176"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/adjust/263327327012786176
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d7eeaa49-e51d-45f2-92e9-2777453d15d2

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-sRuR7Td3qcmiNA93eelA7vkeDIU"
date: Mon, 28 Dec 2026 15:28:51 GMT

{
  "id": "263327327012786176",
  "variantId": "69"
}
```

