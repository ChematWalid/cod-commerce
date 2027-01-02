# POST /finance/ads-spend

Records ad spend. Needs `finance.ad-spend.record`, from a wallet also `finance.entries.record`.

### For one ad of the scarf

```http
POST http://127.0.0.1:23100/finance/ads-spend
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "platform": "tiktok",
  "currency": "DZD",
  "amount": 900,
  "spentOn": "2027-01-02",
  "storeId": "<STORE_DEMO>",
  "productId": "52",
  "adId": "120210000000000002",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-YSruRWu76Kfq3BpMmeAkUpeUYv0"
date: Sat, 02 Jan 2027 09:39:26 GMT

{
  "id": "<AD_SPEND>"
}
```

### In a currency without a rate: 422

```http
POST http://127.0.0.1:23100/finance/ads-spend
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "platform": "meta",
  "currency": "EUR",
  "amount": 100,
  "spentOn": "2027-01-02",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"b4-ZXrgLx7aIj7lJXIt5EDRQGbdtK0"
date: Sat, 02 Jan 2027 09:39:26 GMT

{
  "setWithAnyOf": [
    "edit",
    "correct"
  ],
  "statusCode": 422,
  "code": "finance.rate-missing",
  "message": "This currency has no exchange rate for that day. Set the rate first, then save again."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/ads-spend
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "platform": "tiktok",
  "currency": "DZD",
  "amount": 900,
  "spentOn": "2027-01-02",
  "storeId": "<STORE_DEMO>",
  "productId": "52",
  "adId": "120210000000000002",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7c-XeMfvt1J6wjvsbdUklL6XS3VdQA"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.093Z",
  "path": "/finance/ads-spend"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/ads-spend
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "platform": "tiktok",
  "currency": "DZD",
  "amount": 900,
  "spentOn": "2027-01-02",
  "storeId": "<STORE_DEMO>",
  "productId": "52",
  "adId": "120210000000000002",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"59-9/igCvNsWXRUq+3Lk01egTHYnS0"
date: Sat, 02 Jan 2027 09:39:30 GMT

{
  "statusCode": 404,
  "code": "finance.store-not-found",
  "message": "This store was not found."
}
```

