# POST /employees/:id/pay

Paying needs `team.salaries.pay`; the answer holds the amount only with `team.salaries.view`.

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
etag: W/"8b-JMYx0mdUJUHW/ckXR1xdUAcm41U"
date: Fri, 01 Jan 2027 19:24:17 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T19:24:17.798Z",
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
etag: W/"9d-k9erIxsl3Dt0wPXmw5JbbS80thI"
date: Fri, 01 Jan 2027 19:24:17 GMT

{
  "id": "<PAYMENT>",
  "memberId": "<MEMBER>",
  "idempotencyKey": "january-salary",
  "paidByAdministratorId": "5",
  "paidAt": "2027-01-01T19:24:17.865Z"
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
etag: W/"ac-QuUmUoDgGWZtYm+ryMwTfOLb1IQ"
date: Fri, 01 Jan 2027 19:24:18 GMT

{
  "id": "<PAYMENT>",
  "memberId": "<MEMBER>",
  "amount": 47300,
  "idempotencyKey": "january-salary",
  "paidByAdministratorId": "5",
  "paidAt": "2027-01-01T19:24:17.865Z"
}
```

