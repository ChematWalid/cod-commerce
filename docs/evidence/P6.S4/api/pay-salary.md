# POST /employees/:id/pay

Paying needs `team.salaries.pay` on every store; the answer holds the amount only with `team.salaries.view`.

### With `team.members.edit` only: 403

```http
POST http://127.0.0.1:23100/employees/<MEMBER>/pay
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "idempotencyKey": "january-salary"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8b-W8iPR3ySzu3yIsuanObUAgS0BO0"
date: Sat, 02 Jan 2027 10:16:02 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T10:16:02.608Z",
  "path": "/employees/<MEMBER>/pay"
}
```

### The owner, as a form on another site could send it: 415

```http
POST http://127.0.0.1:23100/employees/<MEMBER>/pay
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: text/plain

{
  "idempotencyKey": "january-salary"
}

HTTP/1.1 415 Unsupported Media Type
content-type: application/json; charset=utf-8
etag: W/"7e-tYZ+jYmdSmr6FBkFFhU9C4tmpMo"
date: Sat, 02 Jan 2027 10:16:02 GMT

{
  "statusCode": 415,
  "code": "request.json-required",
  "message": "request.json-required",
  "path": "/employees/<MEMBER>/pay"
}
```

### With `team.salaries.pay` and not `.view`: 200, no amount

```http
POST http://127.0.0.1:23100/employees/<MEMBER>/pay
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "idempotencyKey": "january-salary"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"9d-Fi2wYnRl07HU1ZVVm/2i749iXlI"
date: Sat, 02 Jan 2027 10:16:02 GMT

{
  "id": "<PAYMENT>",
  "memberId": "<MEMBER>",
  "idempotencyKey": "january-salary",
  "paidByAdministratorId": "5",
  "paidAt": "2027-01-02T10:16:02.742Z"
}
```

### The owner sends the same key: the same payment, with its amount

```http
POST http://127.0.0.1:23100/employees/<MEMBER>/pay
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "idempotencyKey": "january-salary"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"ac-pBBygiZALtdPgB5lvvLKiirb/vs"
date: Sat, 02 Jan 2027 10:16:02 GMT

{
  "id": "<PAYMENT>",
  "memberId": "<MEMBER>",
  "amount": 47300,
  "idempotencyKey": "january-salary",
  "paidByAdministratorId": "5",
  "paidAt": "2027-01-02T10:16:02.742Z"
}
```

