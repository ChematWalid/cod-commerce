# GET /finance/cashout/delivery/:agentId/orders

The orders whose cash a company holds. Needs `finance.carrier-cash.view`.

### The first two orders, with the sums of them all

```http
GET http://127.0.0.1:23100/finance/cashout/delivery/<COURIER>/orders?limit=2
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1f2-k/b8UhsQyGeZ1uv4aMnjWosNWas"
date: Sat, 02 Jan 2027 07:55:38 GMT

{
  "rows": [
    {
      "id": "<ORDER_PAID>",
      "storeId": "<STORE_DEMO>",
      "orderNumber": "#00000001",
      "amount": 3500,
      "endedAt": "2027-01-02T07:55:09.219Z",
      "suggestLeaveOut": false
    },
    {
      "id": "<ORDER_PAID_TOO>",
      "storeId": "<STORE_DEMO>",
      "orderNumber": "#00000002",
      "amount": 3500,
      "endedAt": "2027-01-02T07:55:09.433Z",
      "suggestLeaveOut": false
    }
  ],
  "nextCursor": "<ORDER_PAID_TOO>",
  "amount": "40000",
  "orderCount": 12,
  "charges": "2430",
  "heldKey": "<HELD_KEY>"
}
```

### Delivered before today

```http
GET http://127.0.0.1:23100/finance/cashout/delivery/<COURIER>/orders?deliveredBefore=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13d-pKhu1Uh/q4Eynfic4Hoz0AQz8ds"
date: Sat, 02 Jan 2027 07:55:38 GMT

{
  "rows": [
    {
      "id": "<ORDER_OLDER>",
      "storeId": "<STORE_DEMO>",
      "orderNumber": "#00000005",
      "amount": 3500,
      "endedAt": "2026-12-31T07:55:10.065Z",
      "suggestLeaveOut": false
    }
  ],
  "nextCursor": null,
  "amount": "3500",
  "orderCount": 1,
  "charges": "0",
  "heldKey": "<HELD_KEY>"
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/cashout/delivery/<COURIER>/orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9d-lHWMXtuhldlNqzt2b0D/LInOriI"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.195Z",
  "path": "/finance/cashout/delivery/<COURIER>/orders"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/finance/cashout/delivery/<COURIER>/orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"66-rLJGc447wyUc9QS9UFEzR94g8L0"
date: Sat, 02 Jan 2027 07:55:46 GMT

{
  "statusCode": 404,
  "code": "finance.carrier-not-found",
  "message": "This delivery company was not found."
}
```

