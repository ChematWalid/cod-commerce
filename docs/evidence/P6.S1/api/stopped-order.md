# POST /api/store/orders for a product whose orders are stopped

The buyer's quote is taken while the product can still be ordered; the server refuses the order placed with it afterwards, names the line and why, and writes no order.

### Uncounted, orders open: placed

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 203.0.113.41

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000091",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Amina Buyer",
    "phone": "0555020001",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "81",
      "quantity": 1
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 01 Jan 2027 12:50:07 GMT

{
  "id": "264736950022311936",
  "status": "pending",
  "total": 3000,
  "shippingPrice": 500,
  "subtotal": 2500,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Amina Buyer",
    "phone": "+213555020001",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "81",
      "quantity": 1,
      "unitPrice": 2500,
      "totalPrice": 2500
    }
  ],
  "track": "#00000003"
}
```

### Uncounted, marked sold out and stopped: refused

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 203.0.113.42

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000092",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Amina Buyer",
    "phone": "0555020002",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "81",
      "quantity": 1
    }
  ]
}

HTTP/1.1 409 Conflict
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 01 Jan 2027 12:50:07 GMT

{
  "code": "QUOTE_MISMATCH",
  "quote": {
    "currency": "DZD",
    "lines": [
      {
        "key": "81",
        "productId": "53",
        "variantId": "81",
        "quantity": 1,
        "originalPrice": 2500,
        "unitPrice": 2500,
        "totalPrice": 2500,
        "discounts": []
      }
    ],
    "discounts": [],
    "subtotal": 2500,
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
    "total": 3000,
    "savings": 0,
    "nudge": null,
    "applied": [],
    "skipped": [],
    "rejectedCodes": [],
    "rejectedAddons": [],
    "suggestions": [],
    "quoteToken": null,
    "expiresAt": null,
    "available": false,
    "orderPricingMode": "quote",
    "lineProblems": [
      {
        "variantId": "81",
        "reason": "sold-out"
      }
    ]
  }
}
```

### Counted, stopped, the last unit just gone: refused

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 203.0.113.43

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000093",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Amina Buyer",
    "phone": "0555020003",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "82",
      "quantity": 1
    }
  ]
}

HTTP/1.1 409 Conflict
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 01 Jan 2027 12:50:09 GMT

{
  "code": "QUOTE_MISMATCH",
  "quote": {
    "currency": "DZD",
    "lines": [
      {
        "key": "82",
        "productId": "54",
        "variantId": "82",
        "quantity": 1,
        "originalPrice": 2500,
        "unitPrice": 2500,
        "totalPrice": 2500,
        "discounts": []
      }
    ],
    "discounts": [],
    "subtotal": 2500,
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
    "total": 3000,
    "savings": 0,
    "nudge": null,
    "applied": [],
    "skipped": [],
    "rejectedCodes": [],
    "rejectedAddons": [],
    "suggestions": [],
    "quoteToken": null,
    "expiresAt": null,
    "available": false,
    "orderPricingMode": "quote",
    "lineProblems": [
      {
        "variantId": "82",
        "reason": "sold-out"
      }
    ]
  }
}
```

### Counted, stopped, one unit left of the two asked: refused

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 203.0.113.44

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000094",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Amina Buyer",
    "phone": "0555020004",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "83",
      "quantity": 2
    }
  ]
}

HTTP/1.1 409 Conflict
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Fri, 01 Jan 2027 12:50:10 GMT

{
  "code": "QUOTE_MISMATCH",
  "quote": {
    "currency": "DZD",
    "lines": [
      {
        "key": "83",
        "productId": "55",
        "variantId": "83",
        "quantity": 2,
        "originalPrice": 2500,
        "unitPrice": 2500,
        "totalPrice": 5000,
        "discounts": []
      }
    ],
    "discounts": [],
    "subtotal": 5000,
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
    "total": 5500,
    "savings": 0,
    "nudge": null,
    "applied": [],
    "skipped": [],
    "rejectedCodes": [],
    "rejectedAddons": [],
    "suggestions": [],
    "quoteToken": null,
    "expiresAt": null,
    "available": false,
    "orderPricingMode": "quote",
    "lineProblems": [
      {
        "variantId": "83",
        "reason": "too-few-left"
      }
    ]
  }
}
```

