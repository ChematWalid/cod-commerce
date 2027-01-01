# POST /api/store/cart-quote with a pack

A line of a pack names its `contents`: what is in ONE pack. The server compares them with what the pack allows.

### Every product chosen: priced, with a token

```http
POST http://127.0.0.1:23001/api/store/cart-quote
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 203.0.113.70

{
  "lines": [
    {
      "variantId": "9",
      "quantity": 1,
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "16",
          "quantity": 1
        },
        {
          "variantId": "17",
          "quantity": 1
        }
      ]
    }
  ],
  "destination": {
    "provinceCode": "16",
    "townOns": "1601",
    "stopdesk": false
  },
  "phone": "+213555123456"
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Tue, 29 Dec 2026 09:04:05 GMT

{
  "currency": "DZD",
  "lines": [
    {
      "key": "9",
      "productId": "6",
      "variantId": "9",
      "quantity": 1,
      "originalPrice": 6900,
      "unitPrice": 6900,
      "totalPrice": 6900,
      "discounts": []
    }
  ],
  "discounts": [],
  "subtotal": 6900,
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
  "total": 7400,
  "savings": 0,
  "nudge": null,
  "applied": [],
  "skipped": [],
  "rejectedCodes": [],
  "rejectedAddons": [],
  "suggestions": [],
  "available": true,
  "orderPricingMode": "quote",
  "lineProblems": [],
  "quoteToken": "[REDACTED]",
  "expiresAt": "2026-12-29T09:19:05.000Z"
}
```

### Nothing chosen: choice-needed, no token

```http
POST http://127.0.0.1:23001/api/store/cart-quote
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 203.0.113.70

{
  "lines": [
    {
      "variantId": "9",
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

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Tue, 29 Dec 2026 09:04:05 GMT

{
  "currency": "DZD",
  "lines": [
    {
      "key": "9",
      "productId": "6",
      "variantId": "9",
      "quantity": 1,
      "originalPrice": 6900,
      "unitPrice": 6900,
      "totalPrice": 6900,
      "discounts": []
    }
  ],
  "discounts": [],
  "subtotal": 6900,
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
  "total": 7400,
  "savings": 0,
  "nudge": null,
  "applied": [],
  "skipped": [],
  "rejectedCodes": [],
  "rejectedAddons": [],
  "suggestions": [],
  "available": false,
  "orderPricingMode": "quote",
  "lineProblems": [
    {
      "variantId": "9",
      "reason": "choice-needed",
      "line": 0
    }
  ],
  "quoteToken": null,
  "expiresAt": null
}
```

### One cushion more than the pack holds: pack-changed, no token

```http
POST http://127.0.0.1:23001/api/store/cart-quote
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 203.0.113.70

{
  "lines": [
    {
      "variantId": "9",
      "quantity": 1,
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "16",
          "quantity": 3
        }
      ]
    }
  ],
  "destination": {
    "provinceCode": "16",
    "townOns": "1601",
    "stopdesk": false
  },
  "phone": "+213555123456"
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Tue, 29 Dec 2026 09:04:05 GMT

{
  "currency": "DZD",
  "lines": [
    {
      "key": "9",
      "productId": "6",
      "variantId": "9",
      "quantity": 1,
      "originalPrice": 6900,
      "unitPrice": 6900,
      "totalPrice": 6900,
      "discounts": []
    }
  ],
  "discounts": [],
  "subtotal": 6900,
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
  "total": 7400,
  "savings": 0,
  "nudge": null,
  "applied": [],
  "skipped": [],
  "rejectedCodes": [],
  "rejectedAddons": [],
  "suggestions": [],
  "available": false,
  "orderPricingMode": "quote",
  "lineProblems": [
    {
      "variantId": "9",
      "reason": "pack-changed",
      "line": 0
    }
  ],
  "quoteToken": null,
  "expiresAt": null
}
```

