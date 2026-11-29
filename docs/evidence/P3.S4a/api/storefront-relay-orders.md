# POST /api/store/orders (the storefront relay)

The browser posts the draft to its own storefront, which names the store of the `Host` itself, signs the call and relays the api's answer (ADR 0008, D3425): a 201 or 202 only in the contract's shape, a 409 only as a mismatch or a spent token, a 429 empty with its `Retry-After`. The checkout's Turnstile token rides in the draft; the api checks it at siteverify (here the local stub) and holds the order when the check fails, without telling the buyer.

### A draft with a Turnstile token the stub passes (hostname, action and store as cdata): 201 with the order number

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000005",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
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
date: Sun, 29 Nov 2026 03:46:58 GMT

{
  "id": "252641463995731968",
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
  "track": "#00000007"
}
```

### A draft with a token the stub refuses: held, the same 201 with `track: null` (the buyer reads the normal thank-you page)

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000006",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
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
date: Sun, 29 Nov 2026 03:46:59 GMT

{
  "id": "252641465593761792",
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

### A draft without a token (an in-app browser that never loaded the challenge): accepted, recorded as `TURNSTILE_MISSING` (D3413, see codOrders)

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000007",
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
date: Sun, 29 Nov 2026 03:46:59 GMT

{
  "id": "252641468403945472",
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
  "track": "#00000008"
}
```

### An empty draft: 400 with a code only

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json

{}

HTTP/1.1 400 Bad Request
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sun, 29 Nov 2026 03:47:00 GMT

{
  "code": "order.invalid-draft"
}
```

### Call 132 of the cart quote from one client address within a minute (the first 131 answered 200): 429, empty, with the api's `Retry-After` passed on

```http
POST http://127.0.0.1:23001/api/store/cart-quote
Host: demo.localhost
Origin: http://demo.localhost
CF-Connecting-IP: 192.0.2.77
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ],
  "destination": {
    "provinceCode": "16",
    "townOns": "1601",
    "stopdesk": false
  },
  "phone": "+213555123456"
}

HTTP/1.1 429 Too Many Requests
cache-control: private, no-store
retry-after: 1
date: Sun, 29 Nov 2026 03:47:05 GMT
```

