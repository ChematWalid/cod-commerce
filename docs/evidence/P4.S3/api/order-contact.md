# The buyer's contact: PATCH /orders/:id/contact

Changes the buyer's name, phone and address until delivery (D4305); the cart, delivery and note stay. A new phone of a pending order may re-price it (the buyer's offers), so `expectedTotal` defaults to the stored total and a different total is 409. `orders.edit`.

### Change the name and the address: 200, `carrierNotified` false (no parcel yet)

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

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"db-Ybwg0YOwcY3kU/TdOChFZoakjFU"
date: Sat, 19 Dec 2026 22:22:21 GMT

{
  "before": {
    "goods": 8160,
    "shipping": 0,
    "discounts": 0,
    "total": 8160
  },
  "after": {
    "goods": 8160,
    "shipping": 0,
    "discounts": 0,
    "total": 8160
  },
  "delta": 0,
  "drift": 0,
  "lines": [],
  "fields": [
    "customerName",
    "address"
  ],
  "carrierNotified": false
}
```

### A phone no Algerian line has: 400 invalid-input

```http
PATCH http://127.0.0.1:23100/orders/260169900335566848/contact
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Amina Buyer",
  "phone": "123",
  "address": "Rue de test 3"
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"8e-I0rX4Oyl8eLUbAhHmSmYGlGWYGs"
date: Sat, 19 Dec 2026 22:22:21 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/260169900335566848/contact"
}
```

