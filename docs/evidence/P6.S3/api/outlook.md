# GET /finance/outlook

What falls due against the cash. Needs `finance.wallets.view`, `inventory.buy-prices` and `finance.expenses.view`.

### The next 30 days

```http
GET http://127.0.0.1:23100/finance/outlook?days=30
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"58-Wni3RPLvnnUcJO1N/jaaYYYNSgs"
date: Sat, 02 Jan 2027 07:55:41 GMT

{
  "cashNow": "455000",
  "due": [],
  "dueTotal": "0",
  "cashAfter": "455000",
  "dueWithoutWallet": "0"
}
```

### A window that is not offered: 422

```http
GET http://127.0.0.1:23100/finance/outlook?days=5
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-aKedbPoEayFUoaMKImB5UZBEqW8"
date: Sat, 02 Jan 2027 07:55:41 GMT

{
  "statusCode": 422,
  "code": "finance.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/outlook?days=30
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"82-EIqQQr1OsiaafuJ9wDRWAzDS0IA"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.484Z",
  "path": "/finance/outlook?days=30"
}
```

