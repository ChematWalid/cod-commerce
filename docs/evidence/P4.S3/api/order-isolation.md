# Another business's owner (ADR 0002)

The second business's owner signs in with their own session and channel and names the Arabic store's order. Every answer is the same 404 an unknown id gets; nothing of the order is read or changed.

### Read the other business's order detail: 404 order-not-found

```http
GET http://127.0.0.1:23100/orders/260169900335566848/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7d-MrD2BsSo+2ricyJklwb77vvEiVE"
date: Sat, 19 Dec 2026 22:22:26 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/260169900335566848/detail"
}
```

### Its offer options: 404

```http
GET http://127.0.0.1:23100/orders/260169900335566848/offer-options
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"84-GwhyNn5QkTTE7aFXZwlbKF4clK4"
date: Sat, 19 Dec 2026 22:22:26 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/260169900335566848/offer-options"
}
```

### Edit it: 404

```http
POST http://127.0.0.1:23100/orders/260169900335566848/edit
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "69",
      "quantity": 2
    }
  ],
  "client": {
    "name": "Amina Buyer",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "Rue de test 2",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 3700
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7b-7pESvWTrSxJGo4k44aw9/+fvNTg"
date: Sat, 19 Dec 2026 22:22:26 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/260169900335566848/edit"
}
```

### Add a discount to it: 404

```http
POST http://127.0.0.1:23100/orders/260169900335566848/discounts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 100,
  "note": "x",
  "expectedTotal": 1000
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"80-kl75AAmXVU1Djp6SuhCMxbMNAAg"
date: Sat, 19 Dec 2026 22:22:26 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/260169900335566848/discounts"
}
```

### Change its contact: 404

```http
PATCH http://127.0.0.1:23100/orders/260169900335566848/contact
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Amina Buyer (called back)",
  "phone": "+213555123456",
  "address": "Rue de test 3"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7e-M0iv5iBocUkRKnzaxS+YoSjo4ns"
date: Sat, 19 Dec 2026 22:22:26 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/260169900335566848/contact"
}
```

### Its custom field values: 404

```http
GET http://127.0.0.1:23100/orders/260169900335566848/custom-fields
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"84-bqiT1qE9wFPpmHetnVDcjIEMzSo"
date: Sat, 19 Dec 2026 22:22:26 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/260169900335566848/custom-fields"
}
```

### The buyer's history by its id: 404

```http
GET http://127.0.0.1:23100/orders/client-history?orderId=260169900335566848
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"72-Ae45oia8JSCbNZpZdB8pJQSEI3I"
date: Sat, 19 Dec 2026 22:22:27 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/client-history"
}
```

### Their own custom field definitions: none (the first business's are not theirs)

```http
GET http://127.0.0.1:23100/orders/custom-field-definitions
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"
date: Sat, 19 Dec 2026 22:22:27 GMT

[]
```

