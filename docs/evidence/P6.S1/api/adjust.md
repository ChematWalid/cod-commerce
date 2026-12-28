# POST /inventory/adjust/:id

Corrects a count, with a reason. Needs `inventory.stock.adjust`.

### Take 2 off the shelf

```http
POST http://127.0.0.1:23100/inventory/adjust/263129878218412032
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0cb4bbe4-6edb-4967-ac26-40d6f22aba85

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-jlPgMfaFMe66P2cB2QaIOPTzLuA"
date: Mon, 28 Dec 2026 02:24:12 GMT

{
  "id": "263129878218412032",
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
POST http://127.0.0.1:23100/inventory/adjust/263129878218412032
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0cb4bbe4-6edb-4967-ac26-40d6f22aba85

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-jlPgMfaFMe66P2cB2QaIOPTzLuA"
date: Mon, 28 Dec 2026 02:24:12 GMT

{
  "id": "263129878218412032",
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
POST http://127.0.0.1:23100/inventory/adjust/263129878218412032
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0cb4bbe4-6edb-4967-ac26-40d6f22aba85

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Mon, 28 Dec 2026 02:24:12 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/adjust/263129876989480960
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 6d7ed827-0ddb-45bd-96a1-f21c6d124856

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Mon, 28 Dec 2026 02:24:12 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/adjust/263129878218412032
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a23ab662-508c-4d22-8017-4a81fe2a84ac

{
  "delta": -2,
  "reason": "correction"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Mon, 28 Dec 2026 02:24:12 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/adjust/263129878218412032
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 88bbf482-c6e2-404b-a56a-b25df48332c5

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8e-La5pwOGCr1kLQ9C3IGKHujqAS54"
date: Mon, 28 Dec 2026 02:24:13 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T02:24:13.504Z",
  "path": "/inventory/adjust/263129878218412032"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/adjust/263129878218412032
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: cb034711-893d-40bb-9c51-8fcc4e947214

{
  "delta": -1,
  "reason": "correction"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-hn8PDhWj9tEVYmHW5C+G3jXFkiI"
date: Mon, 28 Dec 2026 02:24:14 GMT

{
  "id": "263129878218412032",
  "variantId": "69"
}
```

