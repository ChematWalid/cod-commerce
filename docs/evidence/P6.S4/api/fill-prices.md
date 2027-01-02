# POST /inventory/order-costs/fill

Sets the buy price of past orders that have none. Needs `inventory.buy-prices.edit` and `inventory.buy-prices`.

### Another number of orders was seen: 409

```http
POST http://127.0.0.1:23100/inventory/order-costs/fill
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e5353a92-d880-4f5a-92b7-b65d537d3501

{
  "variantId": "80",
  "unitCost": 400,
  "seen": 2
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"81-mZWc5596xfY8IbGmSD1YpxQl8ho"
date: Sat, 02 Jan 2027 09:39:32 GMT

{
  "statusCode": 409,
  "code": "inventory.order-costs-changed",
  "message": "What lacks a buy price has changed. Check it and try again."
}
```

### A member without the permission: 403

```http
POST http://127.0.0.1:23100/inventory/order-costs/fill
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 14ea2b5d-3865-4d37-9a66-1c27a460e96c

{
  "variantId": "80",
  "unitCost": 400,
  "seen": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"85-0/4RVhrD/LQcWvbpiHeJSQy1NhE"
date: Sat, 02 Jan 2027 09:39:32 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:32.980Z",
  "path": "/inventory/order-costs/fill"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/inventory/order-costs/fill
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 18a2404d-2158-421d-b9a6-07a7b669b21c

{
  "variantId": "80",
  "unitCost": 400,
  "seen": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"71-LSzqt5eCiDfIYf/GKkESh+ynhJA"
date: Sat, 02 Jan 2027 09:39:33 GMT

{
  "statusCode": 404,
  "code": "inventory.order-costs-not-found",
  "message": "This store never sold, used or lost this."
}
```

### One order gets its price: 204

```http
POST http://127.0.0.1:23100/inventory/order-costs/fill
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: dd3045c1-2275-4c2b-b091-c6097871eebc

{
  "variantId": "80",
  "unitCost": 400,
  "seen": 1
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 09:39:33 GMT
```

### The same Idempotency-Key and body again: 204, nothing changes

```http
POST http://127.0.0.1:23100/inventory/order-costs/fill
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: dd3045c1-2275-4c2b-b091-c6097871eebc

{
  "variantId": "80",
  "unitCost": 400,
  "seen": 1
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 09:39:33 GMT
```

