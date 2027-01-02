# POST /inventory/order-costs/fill, shelf and packaging

Sets the price of what was lost without one. Needs `inventory.buy-prices.edit` and `inventory.buy-prices`.

### The belts get their price: 204

```http
POST http://127.0.0.1:23100/inventory/order-costs/fill
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e83f41cf-c215-4241-b072-1f93daa8696c

{
  "variantId": "81",
  "unitCost": 900,
  "seen": 1
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 09:39:24 GMT
```

### The boxes get theirs: 204

```http
POST http://127.0.0.1:23100/inventory/order-costs/fill
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 6f998998-1a4a-4e72-8e65-003c328deecb

{
  "packagingId": "265049921621590016",
  "unitCost": 40,
  "seen": 1
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 09:39:24 GMT
```

