# POST /orders/:id/exchange

### The amounts changed

```http
POST http://localhost:3100/orders/261737665676705792/exchange
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json
idempotency-key: 8c37cbaf-2d15-4be0-b46a-4a8b71cc4691

{
  "orderClient": {
    "name": "Karim Recorder apimy15za8x",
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
      "itemId": "261737665680900096",
      "quantity": 1
    }
  ],
  "total": 2001,
  "credit": 2500
}

HTTP 409
content-type: application/json; charset=utf-8

{
  "statusCode": 409,
  "code": "order-ops.order-total-changed",
  "message": "The total changed since you checked it. Review the new total and save again."
}
```

### Placed

```http
POST http://localhost:3100/orders/261737665676705792/exchange
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json
idempotency-key: f8e57e09-b01a-4c3e-bba9-6cb542739cf0

{
  "orderClient": {
    "name": "Karim Recorder apimy15za8x",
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
      "itemId": "261737665680900096",
      "quantity": 1
    }
  ],
  "total": 2000,
  "credit": 2500
}

HTTP 201
content-type: application/json; charset=utf-8

{
  "id": "261737680520347648",
  "orderNumber": "#00000008",
  "status": "pending"
}
```
