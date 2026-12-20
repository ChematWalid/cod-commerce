# POST /spam/held/:id/release, /discard, /discard-and-block

The review actions need `orders.spam.manage` on the hold's store. "Not spam" re-quotes the draft, deletes the hold and places the order in one transaction (D4507): it answers the new order's number. Discard removes one hold; discard-and-block removes every hold of a device and blocks that device in every store of the business (D4506). A blocked device's next submit is refused: 403 `order.refused`, nothing written.

### Not spam: the hold of device 62 becomes an order

```http
POST http://127.0.0.1:23100/spam/held/<HOLD_RELEASE>/release
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3d-V+lPArvhXBLe7BpnYplejMmTmRs"

{
  "codOrderId": "254661303841329152",
  "orderNumber": "#00000002"
}
```

### Releasing it a second time: refused, the hold is gone

```http
POST http://127.0.0.1:23100/spam/held/<HOLD_RELEASE>/release
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"1e-hlD9XgObxd8OrTlJMMQ6rWC4CfI"

{
  "code": "spam.hold-not-found"
}
```

### Discard: one hold removed

```http
POST http://127.0.0.1:23100/spam/held/<HOLD_DISCARD>/discard
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"f-1KUtRmeX1sm0aRdHhL/MHMPEsUA"

{
  "discarded": 1
}
```

### Discard 2 and block the device (device 64, two holds)

```http
POST http://127.0.0.1:23100/spam/held/discard-and-block
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "deviceKey": "00000000-0000-4000-8000-000000000064",
  "reason": "fake_orders"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1e-I/5aC3HS/i+kSXjYMc/BsH9BZcQ"

{
  "discarded": 2,
  "blocked": true
}
```

### A clean order from the blocked device: refused, 403 order.refused

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.10
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000064",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Sample Buyer",
    "phone": "0555123456",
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
date: Fri, 04 Dec 2026 17:33:06 GMT

{
  "code": "order.refused"
}
```

### Held submits left after the three actions (3: the two of device 61 and the one of device 65)

```http
GET http://127.0.0.1:23100/spam/summary
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b-SurHj4sftjXc6WiIuYYZcVvSdaI"

{
  "stores": [
    {
      "storeId": "<STORE_DEMO>",
      "heldCount": 3
    }
  ]
}
```

