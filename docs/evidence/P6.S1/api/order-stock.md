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
date: Fri, 01 Jan 2027 13:00:54 GMT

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
date: Fri, 01 Jan 2027 13:00:55 GMT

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
etag: W/"8a-7UkaEN26mZWilHRt6VU3tkQ8mrk"
date: Fri, 01 Jan 2027 13:00:56 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T13:00:56.085Z",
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
etag: W/"7c-idqD2wD15Lsa6ZsToxzE3mbUfCg"
date: Fri, 01 Jan 2027 13:00:56 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ORDER_FIRST>/stock"
}
```

