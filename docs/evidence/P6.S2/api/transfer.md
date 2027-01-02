# POST /inventory/transfers

Moves units between two locations. Needs `inventory.stock.transfer` and `inventory.locations.view`.

### Eight red bags to the depot

```http
POST http://127.0.0.1:23100/inventory/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a991401b-157a-4af7-8af1-a997fb3f514e

{
  "variantId": "73",
  "fromLocationId": "<STORE_DEMO>",
  "toLocationId": "263626029178818560",
  "quantity": 8
}

HTTP/1.1 204 No Content
date: Tue, 29 Dec 2026 11:15:45 GMT
```

### Two red bags to the old hub

```http
POST http://127.0.0.1:23100/inventory/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: fe170d6e-5524-4be2-8ed2-727d81089e0d

{
  "variantId": "73",
  "fromLocationId": "<STORE_DEMO>",
  "toLocationId": "263626030206423040",
  "quantity": 2
}

HTTP/1.1 204 No Content
date: Tue, 29 Dec 2026 11:15:45 GMT
```

### Three blue bags to the shop

```http
POST http://127.0.0.1:23100/inventory/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: c7402f4b-ce60-4537-b16a-bc03d3486d07

{
  "variantId": "74",
  "fromLocationId": "<STORE_DEMO>",
  "toLocationId": "263626029711495168",
  "quantity": 3
}

HTTP/1.1 204 No Content
date: Tue, 29 Dec 2026 11:15:45 GMT
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: c0fe60bf-bbb4-4126-bf3c-ad7dfa513604

{
  "variantId": "73",
  "fromLocationId": "<STORE_DEMO>",
  "toLocationId": "263626029178818560",
  "quantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7e-YZGoMqLeiqmhgZacFHfKbvmGvyE"
date: Tue, 29 Dec 2026 11:15:46 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:15:46.133Z",
  "path": "/inventory/transfers"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 415bb809-4db0-4594-a799-1073959f79f6

{
  "variantId": "73",
  "fromLocationId": "<STORE_DEMO>",
  "toLocationId": "263626029178818560",
  "quantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Tue, 29 Dec 2026 11:15:46 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### The last red bag leaves the old hub

```http
POST http://127.0.0.1:23100/inventory/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: dfd2f62d-3be7-47e6-868d-113cc04b4675

{
  "variantId": "73",
  "fromLocationId": "263626030206423040",
  "toLocationId": "<STORE_DEMO>",
  "quantity": 1
}

HTTP/1.1 204 No Content
date: Tue, 29 Dec 2026 11:15:52 GMT
```

