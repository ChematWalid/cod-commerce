# GET /finance/pnl/changes

What changed a range after it ended. Needs `finance.profit.view`; the name of a cost needs `finance.expenses.view`.

### The rents of past months were typed today

```http
GET http://127.0.0.1:23100/finance/pnl/changes?from=2026-11-01&to=2027-01-01
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3ac-0VVeT7JlUFg3SA7pnt0O8o5/Pvg"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "rows": [
    {
      "kind": "expense-changed",
      "storeId": null,
      "day": "2027-01-01",
      "codOrderId": null,
      "expenseId": "265049864709079040",
      "adSpendId": null,
      "rateId": null,
      "recordedAt": "2027-01-02T09:33:32.790Z",
      "orderNumber": null,
      "expenseName": "Shop rent"
    },
    {
      "kind": "expense-changed",
      "storeId": null,
      "day": "2027-01-01",
      "codOrderId": null,
      "expenseId": "265049864709079040",
      "adSpendId": null,
      "rateId": null,
      "recordedAt": "2027-01-02T09:33:32.146Z",
      "orderNumber": null,
      "expenseName": "Shop rent"
    },
    {
      "kind": "expense-changed",
      "storeId": null,
      "day": "2026-12-01",
      "codOrderId": null,
      "expenseId": "265049864709079040",
      "adSpendId": null,
      "rateId": null,
      "recordedAt": "2027-01-02T09:33:32.144Z",
      "orderNumber": null,
      "expenseName": "Shop rent"
    },
    {
      "kind": "expense-changed",
      "storeId": null,
      "day": "2026-11-01",
      "codOrderId": null,
      "expenseId": "265049864709079040",
      "adSpendId": null,
      "rateId": null,
      "recordedAt": "2027-01-02T09:33:32.141Z",
      "orderNumber": null,
      "expenseName": "Shop rent"
    }
  ],
  "nextCursor": null
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/pnl/changes?from=2026-11-01&to=2027-01-01&storeId=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"b7-Vk48J++qRX8a8iTRipLu0PBHUTQ"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.372Z",
  "path": "/finance/pnl/changes?from=2026-11-01&to=2027-01-01&storeId=<STORE_DEMO>"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/finance/pnl/changes?from=2026-11-01&to=2027-01-01&storeId=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"59-9/igCvNsWXRUq+3Lk01egTHYnS0"
date: Sat, 02 Jan 2027 09:39:30 GMT

{
  "statusCode": 404,
  "code": "finance.store-not-found",
  "message": "This store was not found."
}
```

### With `finance.profit.view` only: no name of a cost

```http
GET http://127.0.0.1:23100/finance/pnl/changes?from=2026-11-01&to=2027-01-01
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"30c-ojWZBMZOBECKgoznHVU1QDDlHMA"
date: Sat, 02 Jan 2027 09:39:32 GMT

{
  "rows": [
    {
      "kind": "some-cost-changed",
      "storeId": null,
      "day": "2027-01-01",
      "codOrderId": null,
      "expenseId": null,
      "adSpendId": null,
      "rateId": null,
      "recordedAt": "2027-01-02T09:33:32.790Z",
      "orderNumber": null
    },
    {
      "kind": "some-cost-changed",
      "storeId": null,
      "day": "2027-01-01",
      "codOrderId": null,
      "expenseId": null,
      "adSpendId": null,
      "rateId": null,
      "recordedAt": "2027-01-02T09:33:32.146Z",
      "orderNumber": null
    },
    {
      "kind": "some-cost-changed",
      "storeId": null,
      "day": "2026-12-01",
      "codOrderId": null,
      "expenseId": null,
      "adSpendId": null,
      "rateId": null,
      "recordedAt": "2027-01-02T09:33:32.144Z",
      "orderNumber": null
    },
    {
      "kind": "some-cost-changed",
      "storeId": null,
      "day": "2026-11-01",
      "codOrderId": null,
      "expenseId": null,
      "adSpendId": null,
      "rateId": null,
      "recordedAt": "2027-01-02T09:33:32.141Z",
      "orderNumber": null
    }
  ],
  "nextCursor": null
}
```

