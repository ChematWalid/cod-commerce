# PATCH /inventory/packages/:id

Changes, links, archives or restores a packaging. Needs `inventory.packaging.edit`.

### Link a second product

```http
PATCH http://127.0.0.1:23100/inventory/packages/264925173189185536
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "productIds": [
    "45",
    "46"
  ]
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:05 GMT
```

### Unlink it

```http
PATCH http://127.0.0.1:23100/inventory/packages/264925173189185536
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "productIds": [
    "45"
  ]
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:05 GMT
```

### Archive: new parcels no longer use it

```http
PATCH http://127.0.0.1:23100/inventory/packages/264925174275510272
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "isArchived": true
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:05 GMT
```

### Restore

```http
PATCH http://127.0.0.1:23100/inventory/packages/264925174275510272
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "isArchived": false
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:05 GMT
```

### Archive it again

```http
PATCH http://127.0.0.1:23100/inventory/packages/264925174275510272
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "isArchived": true
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:05 GMT
```

### Nothing to change: 422

```http
PATCH http://127.0.0.1:23100/inventory/packages/264925173189185536
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"62-by0Kk8igS+iK5+O6c3C6Zp3A2H4"
date: Sat, 02 Jan 2027 01:18:05 GMT

{
  "statusCode": 422,
  "code": "inventory.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A member without the key: 403

```http
PATCH http://127.0.0.1:23100/inventory/packages/264925173189185536
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: fe372f9f-da3e-4f4a-9f75-b5c02cec992c

{
  "lowQuantity": 4
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"90-ifT2djQFL6WVeAdlNgjHuWK9VGY"
date: Sat, 02 Jan 2027 01:18:05 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:05.816Z",
  "path": "/inventory/packages/264925173189185536"
}
```

### Another business: 404

```http
PATCH http://127.0.0.1:23100/inventory/packages/264925173189185536
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 18c343e8-4d19-4394-b5ab-5f83a5866052

{
  "lowQuantity": 4
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6a-QMXTxHiNUkhg4K6GWI/+qd9Rm9A"
date: Sat, 02 Jan 2027 01:18:05 GMT

{
  "statusCode": 404,
  "code": "inventory.packaging-not-found",
  "message": "This packaging is not in this store."
}
```

