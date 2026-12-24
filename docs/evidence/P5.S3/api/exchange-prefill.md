# GET /orders/:id/exchange-prefill

### What the exchange starts from

```http
GET http://localhost:3100/orders/261737665676705792/exchange-prefill
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 200
content-type: application/json; charset=utf-8

{
  "client": {
    "name": "Karim Recorder apimy15za8x",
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
  "deliveryAgentId": "261737661046194176",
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
      "itemId": "261737665680900096",
      "productId": "1",
      "variantId": "1",
      "label": "قميص قطني تجريبي - أحمر / S",
      "unitPrice": 2500,
      "quantity": 1
    },
    {
      "itemId": "261737665680900097",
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
GET http://localhost:3100/orders/261737678381252608/exchange-prefill
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 200
content-type: application/json; charset=utf-8

{
  "eligible": false,
  "reason": "not-delivered"
}
```
