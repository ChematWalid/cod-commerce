# POST /expenses/:id/stop

The last day a cost counts. Needs the same permissions as a change.

### Today is its last day

```http
POST http://127.0.0.1:23100/expenses/<COST_STORAGE>/stop
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endsOn": "2027-01-02",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1b-EVUa7KqO2xURh9LePaE9PZQGIOY"
date: Sat, 02 Jan 2027 09:39:25 GMT

{
  "id": "<COST_STORAGE>"
}
```

### Stopped once more: 409

```http
POST http://127.0.0.1:23100/expenses/<COST_STORAGE>/stop
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endsOn": "2027-01-02",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"8c-oGCOikvNPtEmV+EdE27T/T8HuLU"
date: Sat, 02 Jan 2027 09:39:25 GMT

{
  "statusCode": 409,
  "code": "finance.expense-ended",
  "message": "This cost has ended, so nothing of it is still to come. Add a new one instead."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/expenses/<COST_STORAGE>/stop
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endsOn": "2027-01-02",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8b-NBO8hdndh7jmM+krKjp4wJEAtN4"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:28.781Z",
  "path": "/expenses/<COST_STORAGE>/stop"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/expenses/<COST_STORAGE>/stop
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endsOn": "2027-01-02",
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

