# POST /orders/ban and /orders/unban

Ban a phone (any format, stored E.164) or a device key for the whole business (D4506): every store of the business refuses it with 403 `order.refused`, a store of another business is unaffected. Both calls are idempotent and need `orders.spam.manage` on every store of the business; each change writes its event once (D4511). The Arabic and English stores belong to the first business, the French one to the second.

### Ban 0556100100 (called on the Arabic store)

```http
POST http://127.0.0.1:23100/orders/ban
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "phone": "0556100100",
  "reason": "fake_orders"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"99-bS2YkudqP9NyGH7cmWSCbrQLToA"

{
  "block": {
    "id": "254661316118056960",
    "kind": "phone",
    "value": "+213556100100",
    "reason": "fake_orders",
    "createdAt": "2026-12-04T17:33:09.141Z"
  },
  "created": true
}
```

### Banning it again: created false

```http
POST http://127.0.0.1:23100/orders/ban
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "phone": "0556100100",
  "reason": "fake_orders"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"9a-T2hR2EoI69p8uPgR0tmh2nVJSDY"

{
  "block": {
    "id": "254661316118056960",
    "kind": "phone",
    "value": "+213556100100",
    "reason": "fake_orders",
    "createdAt": "2026-12-04T17:33:09.141Z"
  },
  "created": false
}
```

### An order with the banned number in the Arabic store: 403 order.refused

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.13
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000066",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Sample Buyer",
    "phone": "0556100100",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 403 Forbidden
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 04 Dec 2026 17:33:09 GMT

{
  "code": "order.refused"
}
```

### The same number in the English store of the same business: 403 order.refused

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo2.localhost
Origin: http://demo2.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.14
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000066",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Sample Buyer",
    "phone": "0556100100",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "71",
      "quantity": 1
    }
  ]
}

HTTP/1.1 403 Forbidden
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 04 Dec 2026 17:33:09 GMT

{
  "code": "order.refused"
}
```

### The same number in the French store of the other business: placed, 201 with its number

```http
POST http://127.0.0.1:23001/api/store/orders
Host: second.localhost
Origin: http://second.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.15
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000066",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Sample Buyer",
    "phone": "0556100100",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "73",
      "quantity": 1
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 04 Dec 2026 17:33:10 GMT

{
  "id": "254661321235107840",
  "status": "pending",
  "total": 3700,
  "shippingPrice": 500,
  "subtotal": 3200,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Sample Buyer",
    "phone": "+213556100100",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "73",
      "quantity": 1,
      "unitPrice": 3200,
      "totalPrice": 3200
    }
  ],
  "track": "#00000001"
}
```

### The block list: the banned number and the blocked device (discard-and-block above)

```http
GET http://127.0.0.1:23100/spam/blocks
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"136-GF24xQjMV4BrWvq3jZgSnrQxOyA"

{
  "items": [
    {
      "id": "254661316118056960",
      "kind": "phone",
      "value": "+213556100100",
      "reason": "fake_orders",
      "createdAt": "2026-12-04T17:33:09.141Z"
    },
    {
      "id": "254661305095426048",
      "kind": "device",
      "value": "00000000-0000-4000-8000-000000000064",
      "reason": "fake_orders",
      "createdAt": "2026-12-04T17:33:06.513Z"
    }
  ],
  "nextAfter": null
}
```

### Unban 0556100100

```http
POST http://127.0.0.1:23100/orders/unban
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "phone": "0556100100"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"11-zBHEKW+AFIOFp9GjisvGIdt79Bg"

{
  "unbanned": true
}
```

### The same number in the English store after the unban: placed, 201

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo2.localhost
Origin: http://demo2.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.16
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000066",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Sample Buyer",
    "phone": "0556100100",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "71",
      "quantity": 1
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 04 Dec 2026 17:33:11 GMT

{
  "id": "254661324208869376",
  "status": "pending",
  "total": 3700,
  "shippingPrice": 500,
  "subtotal": 3200,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Sample Buyer",
    "phone": "+213556100100",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "71",
      "quantity": 1,
      "unitPrice": 3200,
      "totalPrice": 3200
    }
  ],
  "track": "#00000005"
}
```

### Unbanning it again: unbanned false

```http
POST http://127.0.0.1:23100/orders/unban
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "phone": "0556100100"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"12-98qSz9lO6qIUsDF8PFmHecszgJU"

{
  "unbanned": false
}
```

