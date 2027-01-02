# POST /expenses/salaries/:id/correction

What a salary really was, never one's own. Needs `finance.expenses.correct`, `finance.expenses.view` and `team.salaries.view`.

### It was 300 less

```http
POST http://127.0.0.1:23100/expenses/salaries/<SALARY_ENTRY>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 47000,
  "note": "300 were paid too much",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2e-Z1RmCh9x+qe8ZPdsvUwrNO79blA"
date: Sat, 02 Jan 2027 09:39:26 GMT

{
  "id": "265051349694021632",
  "isOverdrawn": true
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/expenses/salaries/<SALARY_ENTRY>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 47000,
  "note": "300 were paid too much",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9a-UaV8bVC9QYeuFNTMB874OWr29VI"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:28.933Z",
  "path": "/expenses/salaries/<SALARY_ENTRY>/correction"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/expenses/salaries/<SALARY_ENTRY>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 47000,
  "note": "300 were paid too much",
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
POST http://127.0.0.1:23100/expenses/salaries/<SALARY_ENTRY>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 47000,
  "note": "300 were paid too much",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9a-/GM7gjHbgmDunX3F5kllw9Q5zNI"
date: Sat, 02 Jan 2027 09:39:31 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:31.690Z",
  "path": "/expenses/salaries/<SALARY_ENTRY>/correction"
}
```

