# PATCH /employees/:id, the salary

Setting a salary needs `team.salaries.edit`; the answer shows it only with `team.salaries.view`.

### The owner sets it and sees it: 200

```http
PATCH http://127.0.0.1:23100/employees/<MEMBER>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "baseSalary": 45000
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"11e-X/PDHNJX8JSfdyJdmpSG8UQbQSA"
date: Fri, 01 Jan 2027 19:24:17 GMT

{
  "id": "<MEMBER>",
  "administratorId": "6",
  "email": "noview@demo.example.test",
  "firstName": "NoView",
  "lastName": "Member",
  "status": "active",
  "commissionConfigIds": [],
  "baseSalary": 45000,
  "maxOpenOrders": null,
  "receivingOrders": true,
  "invitedAt": null,
  "joinedAt": "2027-01-01T19:24:06.770Z"
}
```

### With `team.members.edit` only: 403

```http
PATCH http://127.0.0.1:23100/employees/<MEMBER>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "baseSalary": 47300
}

HTTP/1.1 403 Forbidden
cache-control: no-store
referrer-policy: no-referrer
content-type: application/json; charset=utf-8
etag: W/"a3-HGWI+XrIZMGaFLpmsNvCAPK/zmk"
date: Fri, 01 Jan 2027 19:24:17 GMT

{
  "statusCode": 403,
  "code": "team.forbidden",
  "message": "You are not allowed to change this. Ask the owner for the permission.",
  "path": "/employees/<MEMBER>"
}
```

### With `team.salaries.edit` and not `.view`: 200, no salary in the answer

```http
PATCH http://127.0.0.1:23100/employees/<MEMBER>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "baseSalary": 47300
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"10b-Xsn1nVwHuXg/mwnDYpuLfBspefo"
date: Fri, 01 Jan 2027 19:24:17 GMT

{
  "id": "<MEMBER>",
  "administratorId": "6",
  "email": "noview@demo.example.test",
  "firstName": "NoView",
  "lastName": "Member",
  "status": "active",
  "commissionConfigIds": [],
  "maxOpenOrders": null,
  "receivingOrders": true,
  "invitedAt": null,
  "joinedAt": "2027-01-01T19:24:06.770Z"
}
```

