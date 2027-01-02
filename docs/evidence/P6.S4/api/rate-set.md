# POST /finance/exchange-rates

Sets a rate from a day on. Needs `finance.ad-spend.view` and `finance.exchange-rates.edit`, for a past day `finance.exchange-rates.correct`.

### The dollar from today on

```http
POST http://127.0.0.1:23100/finance/exchange-rates
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "currency": "USD",
  "dzdPer100": 24900,
  "validFrom": "2027-01-02",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-t/QUqFXqnMlrADFLc5tzNVRdrrs"
date: Sat, 02 Jan 2027 09:39:27 GMT

{
  "id": "265051354697826304"
}
```

### The dinar has no rate: 422

```http
POST http://127.0.0.1:23100/finance/exchange-rates
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "currency": "DZD",
  "dzdPer100": 100,
  "validFrom": "2027-01-02",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-aKedbPoEayFUoaMKImB5UZBEqW8"
date: Sat, 02 Jan 2027 09:39:27 GMT

{
  "statusCode": 422,
  "code": "finance.invalid-input",
  "message": "Some of the details are not valid."
}
```

### The dollar on a past day: what was spent since counts at it

```http
POST http://127.0.0.1:23100/finance/exchange-rates
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "currency": "USD",
  "dzdPer100": 24600,
  "validFrom": "2027-01-01",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-biW4Pv82OmhgY5k/Uu5zFXpB3oQ"
date: Sat, 02 Jan 2027 09:39:27 GMT

{
  "id": "265051355515715584"
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/exchange-rates
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "currency": "USD",
  "dzdPer100": 24900,
  "validFrom": "2027-01-02",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"81-4+rPqSbulaQ9GaYM6Xxo5stM7qM"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.210Z",
  "path": "/finance/exchange-rates"
}
```

### A past day with `finance.exchange-rates.edit` only: 403

```http
POST http://127.0.0.1:23100/finance/exchange-rates
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "currency": "USD",
  "dzdPer100": 24000,
  "validFrom": "2027-01-01",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"81-OztOgmGlKBQGE/HFcmYNYI7Sd58"
date: Sat, 02 Jan 2027 09:39:31 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:31.574Z",
  "path": "/finance/exchange-rates"
}
```

