# GET /finance/health

What is missing from a profit. Needs `finance.profit.view`; refunds owed need `finance.refunds.view`.

### A product was sold without a buy price

```http
GET http://127.0.0.1:23100/finance/health?from=2026-12-31&to=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5d-74D0sGkgDFy8ByczW1sLU3MhIaI"
date: Sat, 02 Jan 2027 09:39:27 GMT

{
  "items": [
    {
      "key": "buy-prices",
      "count": 1
    },
    {
      "key": "missing-units",
      "count": 3
    }
  ],
  "missingCount": 2
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/health?from=2026-12-31&to=2027-01-02&storeId=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"b2-+Hyk+0DMh3XWj/lx28qJ0JlIAmg"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.333Z",
  "path": "/finance/health?from=2026-12-31&to=2027-01-02&storeId=<STORE_DEMO>"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/finance/health?from=2026-12-31&to=2027-01-02&storeId=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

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

