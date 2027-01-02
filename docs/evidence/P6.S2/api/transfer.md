# POST /inventory/transfers

Moves units between two locations. Needs `inventory.stock.transfer` and `inventory.locations.view`.

### Eight red bags to the depot

```http
POST http://127.0.0.1:23100/inventory/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 871cc225-6bb6-4c09-a8fe-98b9c0ac9f8e

{
  "variantId": "73",
  "fromLocationId": "<STORE_DEMO>",
  "toLocationId": "264925159498977280",
  "quantity": 8
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:01 GMT
```

### Two red bags to the old hub

```http
POST http://127.0.0.1:23100/inventory/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 33049728-10c1-4ba4-b02d-ef43781db817

{
  "variantId": "73",
  "fromLocationId": "<STORE_DEMO>",
  "toLocationId": "264925160534970368",
  "quantity": 2
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:01 GMT
```

### Three blue bags to the shop

```http
POST http://127.0.0.1:23100/inventory/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 214d55db-1ec9-4112-9fc4-6a05f604c3ab

{
  "variantId": "74",
  "fromLocationId": "<STORE_DEMO>",
  "toLocationId": "264925160056819712",
  "quantity": 3
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:01 GMT
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e11bb63e-8d92-4827-a6a2-fe10dc986b07

{
  "variantId": "73",
  "fromLocationId": "<STORE_DEMO>",
  "toLocationId": "264925159498977280",
  "quantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7e-08uOYwno+7SRkmVRQ/7wnIZ1LPc"
date: Sat, 02 Jan 2027 01:18:02 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:02.478Z",
  "path": "/inventory/transfers"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: af2ceeb0-d676-4610-b233-b1444fa35e40

{
  "variantId": "73",
  "fromLocationId": "<STORE_DEMO>",
  "toLocationId": "264925159498977280",
  "quantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Sat, 02 Jan 2027 01:18:02 GMT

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
Idempotency-Key: 04998d42-26b5-456d-80f7-7dc9f9f36058

{
  "variantId": "73",
  "fromLocationId": "264925160534970368",
  "toLocationId": "<STORE_DEMO>",
  "quantity": 1
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:12 GMT
```

