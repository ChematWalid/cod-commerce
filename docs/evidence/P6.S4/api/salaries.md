# GET /expenses/salaries

The salaries paid in a month, by name. Needs `team.salaries.view` and `finance.expenses.view`.

### The payments of this month

```http
GET http://127.0.0.1:23100/expenses/salaries?month=2027-01
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"c7-VTTnIt8OYM/Uvkl07pPxJb7rTRg"
date: Sat, 02 Jan 2027 09:39:25 GMT

{
  "rows": [
    {
      "id": "<SALARY_ENTRY>",
      "memberId": "<MEMBER>",
      "name": "NoView Member",
      "paidOn": "2027-01-02",
      "bookedAmount": 47300,
      "amount": 47300,
      "corrections": []
    }
  ],
  "nextCursor": null,
  "members": {}
}
```

### No month: 422

```http
GET http://127.0.0.1:23100/expenses/salaries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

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
GET http://127.0.0.1:23100/expenses/salaries?month=2027-01
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8a-8Wi0zoJLufjsSGf9V6IbNmvH6QE"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:28.895Z",
  "path": "/expenses/salaries?month=2027-01"
}
```

### Who sees the costs but not each salary: 403

```http
GET http://127.0.0.1:23100/expenses/salaries?month=2027-01
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8a-TYCa9yT+g5/JmDhFRSQJbBCNwlc"
date: Sat, 02 Jan 2027 09:39:31 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:31.612Z",
  "path": "/expenses/salaries?month=2027-01"
}
```

