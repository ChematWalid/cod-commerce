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
etag: W/"8b-UKrJudoElYyOzCOB1ZXg/WLxR7U"
date: Sat, 02 Jan 2027 09:33:31 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:33:31.332Z",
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
etag: W/"9d-dg1OxAz2zuJzdPmE902r3joDgtc"
date: Sat, 02 Jan 2027 09:33:31 GMT

{
  "id": "<PAYMENT>",
  "memberId": "<MEMBER>",
  "idempotencyKey": "january-salary",
  "paidByAdministratorId": "5",
  "paidAt": "2027-01-02T09:33:31.396Z"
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
etag: W/"ac-8BSNQynXj7YI4q10NjzmEjqEpP8"
date: Sat, 02 Jan 2027 09:33:31 GMT

{
  "id": "<PAYMENT>",
  "memberId": "<MEMBER>",
  "amount": 47300,
  "idempotencyKey": "january-salary",
  "paidByAdministratorId": "5",
  "paidAt": "2027-01-02T09:33:31.396Z"
}
```

