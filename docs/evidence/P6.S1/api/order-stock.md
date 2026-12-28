# GET /orders/:id/stock

Two orders of 5 are open and 5 are on the shelf, so both are short. Needs `orders.stock-warnings.view`; how many are left also needs `inventory.stock.view`.

### The owner: short, none left after the other order

```http
GET http://127.0.0.1:23100/orders/<ORDER_FIRST>/stock
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3c-rVQanj/ZlJvXfJlgonlzX4v9NOM"
date: Mon, 28 Dec 2026 15:46:19 GMT

{
  "lines": [
    {
      "variantId": "110",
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
etag: W/"2e-YV9BbzksOiosSQC/+NbQZMB1Nv4"
date: Mon, 28 Dec 2026 15:46:20 GMT

{
  "lines": [
    {
      "variantId": "110",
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
etag: W/"8a-Q/2AE/8xUNSO1oh+BlBx9VI3dqk"
date: Mon, 28 Dec 2026 15:46:21 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T15:46:21.650Z",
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
etag: W/"7c-zfjrV8ZzrktaVFc4ZBcRnYmYJdI"
date: Mon, 28 Dec 2026 15:46:21 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ORDER_FIRST>/stock"
}
```

