# POST /orders/:id/exchange-quote

### Exchange not possible

```http
POST http://localhost:3100/orders/261713957285265408/exchange-quote
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{
  "orderClient": {
    "name": "Karim Recorder apimy12m1lq",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home"
  },
  "orderItems": [
    {
      "variantId": "7",
      "quantity": 1
    }
  ],
  "returned": [
    {
      "itemId": "261713942416457728",
      "quantity": 1
    }
  ]
}

HTTP 409
content-type: application/json; charset=utf-8

{
  "statusCode": 409,
  "code": "returns.exchange-not-delivered",
  "message": "Only a delivered order can be exchanged. Wait until this one is delivered. If it was cancelled or came back, make a new order."
}
```

### What it costs

```http
POST http://localhost:3100/orders/261713942412263424/exchange-quote
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{
  "orderClient": {
    "name": "Karim Recorder apimy12m1lq",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home"
  },
  "orderItems": [
    {
      "variantId": "7",
      "quantity": 1
    }
  ],
  "returned": [
    {
      "itemId": "261713942416457728",
      "quantity": 1
    }
  ]
}

HTTP 200
content-type: application/json; charset=utf-8

{
  "total": 2000,
  "shipping": 500,
  "discounts": 0,
  "unavailableVariantIds": [],
  "deliveryPriced": true,
  "credit": 2500,
  "collect": 0,
  "owed": 500
}
```
