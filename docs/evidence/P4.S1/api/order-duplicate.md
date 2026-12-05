# Duplicate and pre-confirm: /orders/:id/duplicate-prefill, /duplicate, /pre-confirm

`duplicate-prefill` reads an order's buyer and cart and re-prices the cart at today's prices (`original.total` as placed, `calculated` now) and writes nothing; `duplicate` places the buyer and lines sent as a new pending order in the same store at the server's calculated total, never a sent price (D4110); `pre-confirm` shows what a confirm would meet now (warnings, or a block) without moving the order. They need `orders.create` and `orders.confirm`.

### The prefill of an order: its buyer, its cart, the total as placed and the total at today's prices

```http
GET http://127.0.0.1:23100/orders/254723570482024448/duplicate-prefill
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"189-Aahn3LChJ2ll8EuZMESRIVPWh7k"
date: Fri, 04 Dec 2026 21:40:38 GMT

{
  "client": {
    "name": "Test Buyer",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "Rue de test 1",
    "deliveryType": "home",
    "note": null
  },
  "items": [
    {
      "variantId": "69",
      "productId": "41",
      "quantity": 1
    }
  ],
  "deliveryAgentId": null,
  "original": {
    "total": 3700
  },
  "calculated": {
    "total": 3700,
    "shipping": 500,
    "discounts": 0,
    "unavailableVariantIds": [],
    "deliveryPriced": true
  },
  "copiedFrom": "#00000008"
}
```

### Duplicate it with the prefill as the form returns it: 201, a new pending order with its own number

```http
POST http://127.0.0.1:23100/orders/254723570482024448/duplicate
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderClient": {
    "name": "Test Buyer",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "Rue de test 1",
    "deliveryType": "home",
    "note": null
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"48-Ub/6FP7B/up8JMHnCgUL7JUXZEI"
date: Fri, 04 Dec 2026 21:40:39 GMT

{
  "id": "254723601448570880",
  "orderNumber": "#00000009",
  "status": "pending"
}
```

### A body with a price on a line: 400 invalid-input (the server prices)

```http
POST http://127.0.0.1:23100/orders/254723570482024448/duplicate
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderClient": {
    "name": "Test Buyer",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "Rue de test 1",
    "deliveryType": "home",
    "note": null
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1,
      "price": 1
    }
  ]
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"90-Mqe1oScDkKSEwWKGqGgHx2EMjs4"
date: Fri, 04 Dec 2026 21:40:39 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/254723570482024448/duplicate"
}
```

### Pre-confirm of a pending order: 200, warnings (none here), nothing blocked

```http
GET http://127.0.0.1:23100/orders/254723570482024448/pre-confirm
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"f-qOnA/C9SOc9LcVJFceEQk4jhluk"
date: Fri, 04 Dec 2026 21:40:39 GMT

{
  "warnings": []
}
```

