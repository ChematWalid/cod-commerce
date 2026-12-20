# Create and duplicate an order

`POST /orders/quote` prices a cart as a create would place it (the form's live total, writing nothing). `POST /orders` places it in the active store at the calculated total (D4110): 409 `order-total-changed` when it differs from `expectedTotal`; the `Idempotency-Key` header (a uuid) places it once, a retry answers the same order, another body under the same key is 422, no key is 400 (D4300). `duplicate-prefill` and `duplicate` do the same from an existing order. `orders.create`.

### Quote two pieces for a new buyer: 200, the totals

```http
POST http://127.0.0.1:23100/orders/quote
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "storeId": "<STORE_DEMO>",
  "orderClient": {
    "name": "Karim Buyer",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "Rue de test 9",
    "deliveryType": "home",
    "note": null
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 2
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5c-vt1TSa0WfGXa4cjXPuB+KmczHeg"
date: Sat, 19 Dec 2026 22:22:23 GMT

{
  "total": 6260,
  "shipping": 500,
  "discounts": 0,
  "unavailableVariantIds": [],
  "deliveryPriced": true
}
```

### Create at a total other than today's: 409 order-total-changed, nothing placed

```http
POST http://127.0.0.1:23100/orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0001-4000-8000-000000000001

{
  "storeId": "<STORE_DEMO>",
  "orderClient": {
    "name": "Karim Buyer",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "Rue de test 9",
    "deliveryType": "home",
    "note": null
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 2
    }
  ],
  "expectedTotal": 1
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"a3-bUcheMUR5UjyaHk8zjSlY6f3Nvs"
date: Sat, 19 Dec 2026 22:22:23 GMT

{
  "statusCode": 409,
  "code": "order-ops.order-total-changed",
  "message": "The total changed since you checked it. Review the new total and save again.",
  "path": "/orders"
}
```

### Create without an idempotency key: 400

```http
POST http://127.0.0.1:23100/orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "storeId": "<STORE_DEMO>",
  "orderClient": {
    "name": "Karim Buyer",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "Rue de test 9",
    "deliveryType": "home",
    "note": null
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 2
    }
  ],
  "expectedTotal": 6260
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"8d-xgmLM98AsqheavfPfT/OmeQTRrw"
date: Sat, 19 Dec 2026 22:22:23 GMT

{
  "statusCode": 400,
  "code": "order-ops.idempotency-key-required",
  "message": "This form expired. Reload the page and try again.",
  "path": "/orders"
}
```

### Create at the quoted total with a key: 201, a pending order with its number

```http
POST http://127.0.0.1:23100/orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0001-4000-8000-000000000001

{
  "storeId": "<STORE_DEMO>",
  "orderClient": {
    "name": "Karim Buyer",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "Rue de test 9",
    "deliveryType": "home",
    "note": null
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 2
    }
  ],
  "expectedTotal": 6260
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"48-HG5oXN28QKr4Y01Yxt7EDMx0rLg"
date: Sat, 19 Dec 2026 22:22:24 GMT

{
  "id": "260169928793919488",
  "orderNumber": "#00000003",
  "status": "pending"
}
```

### The same request again with the same key (a retry): 201, the same order, none placed

```http
POST http://127.0.0.1:23100/orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0001-4000-8000-000000000001

{
  "storeId": "<STORE_DEMO>",
  "orderClient": {
    "name": "Karim Buyer",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "Rue de test 9",
    "deliveryType": "home",
    "note": null
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 2
    }
  ],
  "expectedTotal": 6260
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"48-HG5oXN28QKr4Y01Yxt7EDMx0rLg"
date: Sat, 19 Dec 2026 22:22:24 GMT

{
  "id": "260169928793919488",
  "orderNumber": "#00000003",
  "status": "pending"
}
```

### The same key with another cart: 422 idempotency-key-reused

```http
POST http://127.0.0.1:23100/orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0001-4000-8000-000000000001

{
  "storeId": "<STORE_DEMO>",
  "orderClient": {
    "name": "Karim Buyer",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "Rue de test 9",
    "deliveryType": "home",
    "note": null
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 3
    }
  ],
  "expectedTotal": 6260
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"a6-2b8zDbVAfTu1gHJDbnJMANdGle0"
date: Sat, 19 Dec 2026 22:22:25 GMT

{
  "statusCode": 422,
  "code": "order-ops.idempotency-key-reused",
  "message": "This form was already used for another order. Reload the page and try again.",
  "path": "/orders"
}
```

### The prefill of an order for a copy: its buyer, its cart, the total as placed and the total today

```http
GET http://127.0.0.1:23100/orders/260169895570837504/duplicate-prefill
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"18a-pHj1dXeX1MrZvKc0bTH6Vi4b3gg"
date: Sat, 19 Dec 2026 22:22:25 GMT

{
  "client": {
    "name": "Amina Buyer",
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
  "copiedFrom": "#00000001"
}
```

### Duplicate it with a key: 201, a new pending order

```http
POST http://127.0.0.1:23100/orders/260169895570837504/duplicate
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0002-4000-8000-000000000002

{
  "orderClient": {
    "name": "Amina Buyer",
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
etag: W/"48-+iv9xGrSnVVMShdsI/e8X67cC7s"
date: Sat, 19 Dec 2026 22:22:26 GMT

{
  "id": "260169934103908352",
  "orderNumber": "#00000004",
  "status": "pending"
}
```

### The duplicate again with the same key: 201, the same copy

```http
POST http://127.0.0.1:23100/orders/260169895570837504/duplicate
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0002-4000-8000-000000000002

{
  "orderClient": {
    "name": "Amina Buyer",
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
etag: W/"48-+iv9xGrSnVVMShdsI/e8X67cC7s"
date: Sat, 19 Dec 2026 22:22:26 GMT

{
  "id": "260169934103908352",
  "orderNumber": "#00000004",
  "status": "pending"
}
```

