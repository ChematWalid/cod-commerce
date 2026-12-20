# POST /api/store/orders: a held submit and a clean one (the storefront relay)

The relay signs the buyer's quote and order for the `Host`'s store and writes the request `User-Agent` into the draft (D4502). The spam engine weighs the verified submit (D4501, standard level, the default): a buyer named `test` with the one-digit number `0555555555` is held for review, not placed (D4504), yet the buyer sees the normal 201: `track` is `null`, the storefront's success page says the order was received (#344) and no order number exists. A clean submit from another device is placed and answers its number.

### A clean order (name Sample Buyer, 0555123456) is placed: 201 with its number

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.2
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

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 04 Dec 2026 17:33:03 GMT

{
  "id": "254661290662825984",
  "status": "pending",
  "total": 3700,
  "shippingPrice": 500,
  "subtotal": 3200,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Sample Buyer",
    "phone": "+213555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1,
      "unitPrice": 3200,
      "totalPrice": 3200
    }
  ],
  "track": "#00000001"
}
```

### An order named test with phone 0555555555 is held: 201, track null, no number

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.3
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000061",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "test",
    "phone": "0555555555",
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

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 04 Dec 2026 17:33:03 GMT

{
  "id": "254661292239884288",
  "status": "pending",
  "total": 3700,
  "shippingPrice": 500,
  "subtotal": 3200,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "test",
    "phone": "+213555555555",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1,
      "unitPrice": 3200,
      "totalPrice": 3200
    }
  ],
  "track": null
}
```

