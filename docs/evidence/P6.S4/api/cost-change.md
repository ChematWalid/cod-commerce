# PATCH /expenses/:id

Renames a cost or changes what comes. Needs `finance.expenses.view` and `finance.expenses.edit`; its amount or wallet, when it is paid from a wallet, also `finance.entries.record`.

### Renamed

```http
PATCH http://127.0.0.1:23100/expenses/<COST_STORAGE>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Storage room, ground floor",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1b-EVUa7KqO2xURh9LePaE9PZQGIOY"
date: Sat, 02 Jan 2027 09:39:24 GMT

{
  "id": "<COST_STORAGE>"
}
```

### Another amount for a day that is booked: 422

```http
PATCH http://127.0.0.1:23100/expenses/<COST_STORAGE>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 9000,
  "validFrom": "2027-01-02",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"9b-mkFvbvBmMcU+Wfe5NEw8F3zKmic"
date: Sat, 02 Jan 2027 09:39:25 GMT

{
  "statusCode": 422,
  "code": "finance.expense-day-out-of-range",
  "message": "Choose a day while this cost runs, after the last payment already recorded for it."
}
```

### A member without a finance permission: 403

```http
PATCH http://127.0.0.1:23100/expenses/<COST_STORAGE>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Storage room, ground floor",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"86-vnO9g1tiufEZL4Bz9WlxwkN6Hhc"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:28.741Z",
  "path": "/expenses/<COST_STORAGE>"
}
```

### Another business names it: 404

```http
PATCH http://127.0.0.1:23100/expenses/<COST_STORAGE>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Storage room, ground floor",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"5a-3y27bdbuf9LHF160v/rbn7CkOj8"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 404,
  "code": "finance.expense-not-found",
  "message": "This cost was not found."
}
```

