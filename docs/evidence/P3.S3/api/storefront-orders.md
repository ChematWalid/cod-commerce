# POST /api/store/orders (local mock)

Until the order intake of P3.S4, an order draft goes to the storefront's local mock (`ORDER_SUBMIT_MODE=mock`, refused outside development and test, D3309). It validates the draft, quotes its cart again and answers like the intake will: 201 with the quote's totals and `mock: true`, nothing persisted; a cart the fresh quote cannot order, or the test token `mismatch`, 409 with the fresh quote (the form's "total changed" path); an invalid draft 400 with a code.

### A draft carrying the token of the cart quote above: 201, the quote's total

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json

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
date: Sat, 28 Nov 2026 18:54:34 GMT

{
  "id": "mock-4b733ce8-f25e-4bcf-a212-e09ab3e1a5c3",
  "status": "pending",
  "total": 6260,
  "shippingPrice": 500,
  "subtotal": 5760,
  "discountTotal": 0,
  "mock": true
}
```

### The test token mismatch: 409 with the fresh quote

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json

{
  "quoteToken": "mismatch",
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

HTTP/1.1 409 Conflict
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sat, 28 Nov 2026 18:54:34 GMT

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
        "unitPrice": 2880,
        "totalPrice": 5760,
        "discounts": [
          {
            "offerId": "252507221143851008",
            "kind": "quantity",
            "amount": 640
          }
        ]
      }
    ],
    "discounts": [],
    "subtotal": 5760,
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
    "total": 6260,
    "savings": 640,
    "nudge": {
      "type": "next_tier",
      "offerId": "252507221143851008",
      "units": 1,
      "tierQuantity": 3,
      "saving": 1920
    },
    "applied": [
      {
        "offerId": "252507221143851008",
        "kind": "quantity",
        "amount": 640
      }
    ],
    "skipped": [],
    "rejectedCodes": [],
    "rejectedAddons": [],
    "suggestions": [],
    "quoteToken": "[REDACTED]",
    "expiresAt": "2026-11-28T19:09:34.000Z",
    "available": true,
    "orderPricingMode": "quote",
    "unavailableVariantIds": []
  }
}
```

### A landline phone: 400 with a code only

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json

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
    "phone": "0251234567",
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

HTTP/1.1 400 Bad Request
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sat, 28 Nov 2026 18:54:34 GMT

{
  "code": "order.invalid-draft"
}
```

