# GET /orders/:id/exchange-prefill

### What the exchange starts from

```http
GET http://localhost:3100/orders/261713942412263424/exchange-prefill
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 200
content-type: application/json; charset=utf-8

{
  "client": {
    "name": "Karim Recorder apimy12m1lq",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "items": [
    {
      "variantId": "1",
      "productId": "1",
      "quantity": 1
    },
    {
      "variantId": "9",
      "productId": "6",
      "quantity": 1
    }
  ],
  "deliveryAgentId": "261713936787701760",
  "original": {
    "total": 7900
  },
  "calculated": {
    "total": 7900,
    "shipping": 500,
    "discounts": 0,
    "unavailableVariantIds": [],
    "deliveryPriced": true
  },
  "copiedFrom": "#00000006",
  "eligible": true,
  "returnable": [
    {
      "itemId": "261713942416457728",
      "productId": "1",
      "variantId": "1",
      "label": "قميص قطني تجريبي - أحمر / S",
      "unitPrice": 2500,
      "quantity": 1
    },
    {
      "itemId": "261713942420652032",
      "productId": "6",
      "variantId": "9",
      "label": "فستان صيفي تجريبي - أسود",
      "unitPrice": 4900,
      "quantity": 1
    }
  ]
}
```

### Not delivered yet

```http
GET http://localhost:3100/orders/261713957285265408/exchange-prefill
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 200
content-type: application/json; charset=utf-8

{
  "eligible": false,
  "reason": "not-delivered"
}
```
