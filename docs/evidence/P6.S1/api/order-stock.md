# GET /orders/:id/stock

Two orders of 5 are open and 5 are on the shelf, so both are short. Needs `orders.stock-warnings.view`; how many are left also needs `inventory.stock.view`.

### The owner: short, none left after the other order

```http
GET http://127.0.0.1:23100/orders/<ORDER_FIRST>/stock
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3c-W4epi/5A5hViyrEPhM+ABPZ8xfM"
date: Tue, 29 Dec 2026 12:31:22 GMT

{
  "lines": [
    {
      "variantId": "115",
      "isShort": true,
      "available": 0
    }
  ]
}
```

### A member who may not see stock: yes or no, no number

```http
GET http://127.0.0.1:23100/orders/<ORDER_FIRST>/stock
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2e-244G4mGil5OfX72IC0SBalZpqXg"
date: Tue, 29 Dec 2026 12:31:23 GMT

{
  "lines": [
    {
      "variantId": "115",
      "isShort": true
    }
  ]
}
```

### A member without the key: 403

```http
GET http://127.0.0.1:23100/orders/<ORDER_FIRST>/stock
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8a-EqpQaEocVYIXXhHnJztAcmQHeEg"
date: Tue, 29 Dec 2026 12:31:23 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T12:31:23.939Z",
  "path": "/orders/<ORDER_FIRST>/stock"
}
```

### Another business: 404

```http
GET http://127.0.0.1:23100/orders/<ORDER_FIRST>/stock
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7c-VB6s6QBKL2R494SxV+MffxDrRMc"
date: Tue, 29 Dec 2026 12:31:23 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ORDER_FIRST>/stock"
}
```

