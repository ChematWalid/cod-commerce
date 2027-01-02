# PUT /finance/settings

Changes that fee. Needs `finance.settings.edit` and `finance.carrier-cash.view`.

### Another fee

```http
PUT http://127.0.0.1:23100/finance/settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "returnFee": 250,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"11-PQyGmdcSmfcaEx9d6W2Qj0fIgxI"
date: Sat, 02 Jan 2027 07:54:49 GMT

{
  "returnFee": 250
}
```

### A negative fee: 422

```http
PUT http://127.0.0.1:23100/finance/settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "returnFee": -1,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-aKedbPoEayFUoaMKImB5UZBEqW8"
date: Sat, 02 Jan 2027 07:54:49 GMT

{
  "statusCode": 422,
  "code": "finance.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A member without a finance permission: 403

```http
PUT http://127.0.0.1:23100/finance/settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "returnFee": 250,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7b-a3Or5/l1n3Qa2m6c/sSsReS8+48"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.797Z",
  "path": "/finance/settings"
}
```

