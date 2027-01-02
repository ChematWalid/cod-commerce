# POST /expenses/entries/:id/correction

What a booked cost really was. Needs `finance.expenses.correct` and `finance.expenses.view`.

### It was 500 less: the wallet gets them back

```http
POST http://127.0.0.1:23100/expenses/entries/<COST_ENTRY>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 7500,
  "note": "The owner took 500 off",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2e-U7mYe2nxb4YbbpuNOIQ4Wn60jb8"
date: Sat, 02 Jan 2027 09:39:25 GMT

{
  "id": "265051347345211392",
  "isOverdrawn": true
}
```

### Already right: nothing is written

```http
POST http://127.0.0.1:23100/expenses/entries/<COST_ENTRY>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 7500,
  "note": "Checked again",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"b-yHl5CkQW7JVvNHB+r5i4h6FZPGk"
date: Sat, 02 Jan 2027 09:39:25 GMT

{
  "id": null
}
```

### Without a note: 422

```http
POST http://127.0.0.1:23100/expenses/entries/<COST_ENTRY>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 0,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-aKedbPoEayFUoaMKImB5UZBEqW8"
date: Sat, 02 Jan 2027 09:39:25 GMT

{
  "statusCode": 422,
  "code": "finance.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/expenses/entries/<COST_ENTRY>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 7500,
  "note": "The owner took 500 off",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"99-GyxHWGgrEA+QrsZpNaJ3a4ZYleA"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:28.857Z",
  "path": "/expenses/entries/<COST_ENTRY>/correction"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/expenses/entries/<COST_ENTRY>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 7500,
  "note": "The owner took 500 off",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7b-9dYISoUNSHhSGZCncssIBGS0leo"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 404,
  "code": "finance.expense-entry-not-found",
  "message": "This amount was not found among the recorded costs."
}
```

### Who records costs but corrects none: 403

```http
POST http://127.0.0.1:23100/expenses/entries/<COST_ENTRY>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 7500,
  "note": "The owner took 500 off",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"99-rPXZOuoNfkSdzQJ6bTUtcRnnCoA"
date: Sat, 02 Jan 2027 09:39:31 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:31.650Z",
  "path": "/expenses/entries/<COST_ENTRY>/correction"
}
```

