# GET /expenses/entries

What was booked, salaries as one amount a month. Needs `finance.expenses.view`.

### What was booked for one cost

```http
GET http://127.0.0.1:23100/expenses/entries?expenseId=<COST_STORAGE>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"18b-zC0MKTgpzsh0sR67JlhT4iCTDjE"
date: Sat, 02 Jan 2027 09:39:25 GMT

{
  "rows": [
    {
      "kind": "cost",
      "id": "<COST_ENTRY>",
      "expenseId": "<COST_STORAGE>",
      "name": "Storage room, ground floor",
      "category": "rent",
      "walletId": "<WALLET_CASH>",
      "dueOn": "2027-01-02",
      "actorId": "2",
      "storeId": null,
      "productId": null,
      "productName": null,
      "bookedAmount": 8000,
      "amount": 8000,
      "corrections": []
    }
  ],
  "nextCursor": null,
  "members": {
    "2": "Demo Owner"
  },
  "costName": "Storage room, ground floor"
}
```

### A last day before the first: 422

```http
GET http://127.0.0.1:23100/expenses/entries?from=2026-12-31&to=2026-12-01
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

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
GET http://127.0.0.1:23100/expenses/entries?expenseId=<COST_STORAGE>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"98-JvDi8PxvNyGNdx21fJb8kDaonFg"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:28.817Z",
  "path": "/expenses/entries?expenseId=<COST_STORAGE>"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/expenses/entries?expenseId=<COST_STORAGE>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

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

