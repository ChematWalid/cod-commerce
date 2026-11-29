# POST /store/orders

The order intake (D3402): a signed call (the store is the one the signature names, never a body field) carrying the draft and the quote token of its cart. The answer is 201 with the pending order and its number, 409 `QUOTE_MISMATCH` with a fresh quote when the token no longer matches the cart or the prices, 409 `QUOTE_USED` for a token already spent, 400 `{ code }` for a draft off the contract. A held intake (a device past its bucket, a refused Turnstile token) answers the same 201 with `track: null`, no number and no order.

### A draft with the token of its cart quote: 201, the pending order and its number (the quote's total)

```http
POST http://127.0.0.1:23100/store/orders
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>
x-client-ip: 192.0.2.10

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000001",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "orderClient": {
    "name": "Test Buyer",
    "phone": "0555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 2
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"161-eyV1F20pgeoKlBL0qYga4ma0GTc"
date: Sun, 29 Nov 2026 03:46:51 GMT

{
  "id": "252641433461198848",
  "status": "pending",
  "total": 6900,
  "shippingPrice": 500,
  "subtotal": 6400,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Test Buyer",
    "phone": "+213555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 2,
      "unitPrice": 3200,
      "totalPrice": 6400
    }
  ],
  "track": "#00000001"
}
```

### The same token from the same device again (a double tap): the same 201, no second order

```http
POST http://127.0.0.1:23100/store/orders
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>
x-client-ip: 192.0.2.10

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000001",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "orderClient": {
    "name": "Test Buyer",
    "phone": "0555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 2
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"161-eyV1F20pgeoKlBL0qYga4ma0GTc"
date: Sun, 29 Nov 2026 03:46:51 GMT

{
  "id": "252641433461198848",
  "status": "pending",
  "total": 6900,
  "shippingPrice": 500,
  "subtotal": 6400,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Test Buyer",
    "phone": "+213555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 2,
      "unitPrice": 3200,
      "totalPrice": 6400
    }
  ],
  "track": "#00000001"
}
```

### The same token from another device: 409 QUOTE_USED

```http
POST http://127.0.0.1:23100/store/orders
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>
x-client-ip: 192.0.2.10

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000002",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "orderClient": {
    "name": "Test Buyer",
    "phone": "0555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 2
    }
  ]
}

HTTP/1.1 409 Conflict
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"15-+GywF3DenYe2rtY7/QfvUTWj8us"
date: Sun, 29 Nov 2026 03:46:52 GMT

{
  "code": "QUOTE_USED"
}
```

### A draft of two pieces under the token of a one-piece quote: 409 QUOTE_MISMATCH with the fresh quote of the two pieces

```http
POST http://127.0.0.1:23100/store/orders
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>
x-client-ip: 192.0.2.10

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000003",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "orderClient": {
    "name": "Test Buyer",
    "phone": "0555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 2
    }
  ]
}

HTTP/1.1 409 Conflict
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"43a-mwssrZsfyuj9173yjGwK03edRAE"
date: Sun, 29 Nov 2026 03:46:52 GMT

{
  "code": "QUOTE_MISMATCH",
  "quote": {
    "currency": "DZD",
    "lines": [
      {
        "key": "35",
        "productId": "21",
        "variantId": "35",
        "quantity": 2,
        "originalPrice": 3200,
        "unitPrice": 3200,
        "totalPrice": 6400,
        "discounts": []
      }
    ],
    "discounts": [],
    "subtotal": 6400,
    "discountTotal": 0,
    "delivery": {
      "resolved": true,
      "fee": 500,
      "overweightFee": 0,
      "waived": false,
      "price": 500,
      "freeShipping": false,
      "speed": "standard"
    },
    "total": 6900,
    "savings": 0,
    "nudge": null,
    "applied": [],
    "skipped": [],
    "rejectedCodes": [],
    "rejectedAddons": [],
    "suggestions": [],
    "available": true,
    "orderPricingMode": "quote",
    "unavailableVariantIds": [],
    "quoteToken": "[REDACTED]",
    "expiresAt": "2026-11-29T04:01:52.000Z"
  }
}
```

### The sixth submit of one device (the first 5 answered 201 and took #00000002 #00000003 #00000004 #00000005 #00000006): held, the same 201 with `track: null`, no number

```http
POST http://127.0.0.1:23100/store/orders
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>
x-client-ip: 192.0.2.10

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000004",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "orderClient": {
    "name": "Test Buyer",
    "phone": "0555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"15a-lTlfD0fs33/wE1Otzv2xMq4M5qk"
date: Sun, 29 Nov 2026 03:46:57 GMT

{
  "id": "252641459054841856",
  "status": "pending",
  "total": 3700,
  "shippingPrice": 500,
  "subtotal": 3200,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Test Buyer",
    "phone": "+213555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 1,
      "unitPrice": 3200,
      "totalPrice": 3200
    }
  ],
  "track": null
}
```

### An empty draft: 400 with a code only

```http
POST http://127.0.0.1:23100/store/orders
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>
x-client-ip: 192.0.2.10

{}

HTTP/1.1 400 Bad Request
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"1e-Qiv3Rff7b7+CwlxcYF65RmWy9BI"
date: Sun, 29 Nov 2026 03:46:57 GMT

{
  "code": "order.invalid-draft"
}
```

### Unsigned: 404, as if the route did not exist

```http
POST http://127.0.0.1:23100/store/orders
Content-Type: application/json

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000003",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "orderClient": {
    "name": "Test Buyer",
    "phone": "0555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ]
}

HTTP/1.1 404 Not Found
date: Sun, 29 Nov 2026 03:46:58 GMT
```

