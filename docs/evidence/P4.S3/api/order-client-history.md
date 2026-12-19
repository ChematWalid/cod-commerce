# Client history: GET /orders/client-history?orderId=

The buyer's orders across the business counted by the order's own phone, keyed by an order id so no caller can probe phones (D4305); `latest` lists only orders the caller may reach. A `phone` other than the order's is 403; an order of another business is 404. `orders.view`.

### The buyer of the order: counts and the latest orders

```http
GET http://127.0.0.1:23100/orders/client-history?orderId=260169900335566848
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13a-f7bpr0h+CQrfB9WkGBlzSRbIFEM"
date: Sat, 19 Dec 2026 22:22:22 GMT

{
  "orders": 2,
  "delivered": 0,
  "returned": 0,
  "cancelled": 0,
  "latest": [
    {
      "id": "260169900335566848",
      "orderNumber": "#00000002",
      "status": "Pending",
      "total": 8160,
      "createdAt": "2026-12-19T22:22:17.486Z"
    },
    {
      "id": "260169895570837504",
      "orderNumber": "#00000001",
      "status": "Pending",
      "total": 3700,
      "createdAt": "2026-12-19T22:22:16.016Z"
    }
  ]
}
```

### A phone that is not the order's: 403

```http
GET http://127.0.0.1:23100/orders/client-history?orderId=260169900335566848&phone=0666000000
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"99-LJXwaOTrzu0X8lXoe6H8T+3RJJg"
date: Sat, 19 Dec 2026 22:22:22 GMT

{
  "statusCode": 403,
  "code": "order-ops.client-history-refused",
  "message": "The buyer history of this order cannot be shown.",
  "path": "/orders/client-history"
}
```

