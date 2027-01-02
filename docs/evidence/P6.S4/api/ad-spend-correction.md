# POST /finance/ads-spend/:id/correction

What ad spend really was. Needs `finance.ad-spend.correct` and `finance.ad-spend.view`.

### It was 100 less

```http
POST http://127.0.0.1:23100/finance/ads-spend/<AD_SPEND>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 800,
  "note": "The bill says so",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-/owDolEjERT1+ywVjQv4qk2mA+U"
date: Sat, 02 Jan 2027 09:39:27 GMT

{
  "id": "265051353322094592"
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/ads-spend/<AD_SPEND>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 800,
  "note": "The bill says so",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9a-uWR7f8nA5gtEwdDQQGCL0BSrX0M"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.133Z",
  "path": "/finance/ads-spend/<AD_SPEND>/correction"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/ads-spend/<AD_SPEND>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 800,
  "note": "The bill says so",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"5f-27kk9YboEHanQBiuGF+bQyxPp4k"
date: Sat, 02 Jan 2027 09:39:30 GMT

{
  "statusCode": 404,
  "code": "finance.ad-spend-not-found",
  "message": "This ad spend was not found."
}
```

### Who records costs but corrects none: 403

```http
POST http://127.0.0.1:23100/finance/ads-spend/<AD_SPEND>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 800,
  "note": "The bill says so",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9a-apb9bHMLyFvZmsZF52veeIMiE6c"
date: Sat, 02 Jan 2027 09:39:31 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:31.774Z",
  "path": "/finance/ads-spend/<AD_SPEND>/correction"
}
```

