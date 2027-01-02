# PUT /finance/health/fixed-costs

The business says it has no cost that comes back. Needs `finance.expenses.add`.

### None comes back

```http
PUT http://127.0.0.1:23100/finance/health/fixed-costs
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "none": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"d-ioql6LrQTDGqxpAfPPElhH6c9fg"
date: Sat, 02 Jan 2027 09:39:26 GMT

{
  "none": true
}
```

### No clear answer: 422

```http
PUT http://127.0.0.1:23100/finance/health/fixed-costs
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "none": "perhaps"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-aKedbPoEayFUoaMKImB5UZBEqW8"
date: Sat, 02 Jan 2027 09:39:26 GMT

{
  "statusCode": 422,
  "code": "finance.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A member without a finance permission: 403

```http
PUT http://127.0.0.1:23100/finance/health/fixed-costs
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "none": true
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"85-nmlZhQbIGO7QvAPP8jGiL74JFVA"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:28.973Z",
  "path": "/finance/health/fixed-costs"
}
```

