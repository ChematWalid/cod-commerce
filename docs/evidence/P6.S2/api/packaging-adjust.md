# POST /inventory/packages/adjust/:id

Corrects the count of a packaging. Needs `inventory.packaging.adjust`.

### Two damaged

```http
POST http://127.0.0.1:23100/inventory/packages/adjust/264925173189185536
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: fcbbd705-537c-42a2-9a76-05d96f86209f

{
  "delta": -2,
  "reason": "damaged"
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:05 GMT
```

### More than there are: 409

```http
POST http://127.0.0.1:23100/inventory/packages/adjust/264925173189185536
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 9d429b1c-fb36-4991-b0f7-0add50e5ee36

{
  "delta": -9999,
  "reason": "theft_or_loss"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"71-aqkx8ANO8oK58UZQMk4Ai8F7bMQ"
date: Sat, 02 Jan 2027 01:18:05 GMT

{
  "statusCode": 409,
  "code": "inventory.not-enough-on-shelf",
  "message": "There are not that many units on the shelf."
}
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/packages/adjust/264925173189185536
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 2fed2ef2-c00b-4ff7-b105-a10363443b49

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"97-W6mFYJ/5HL2QCmyEyEmfgYtU6d4"
date: Sat, 02 Jan 2027 01:18:06 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:06.517Z",
  "path": "/inventory/packages/adjust/264925173189185536"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/packages/adjust/264925173189185536
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 54ed7660-c889-4701-afc7-6bd793de57a0

{
  "delta": 1,
  "reason": "correction"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6a-QMXTxHiNUkhg4K6GWI/+qd9Rm9A"
date: Sat, 02 Jan 2027 01:18:06 GMT

{
  "statusCode": 404,
  "code": "inventory.packaging-not-found",
  "message": "This packaging is not in this store."
}
```

