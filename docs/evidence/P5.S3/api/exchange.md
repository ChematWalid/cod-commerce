# POST /orders/:id/exchange

### The amounts changed

```http
POST http://localhost:3100/orders/261713942412263424/exchange
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json
idempotency-key: 1032699e-3cd7-492e-8900-1fd687e130a4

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
POST http://localhost:3100/orders/261713942412263424/exchange
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json
idempotency-key: 74467e8b-0d43-4d81-b864-a229c81c6187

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
  ],
  "total": 2000,
  "credit": 2500
}

HTTP 201
content-type: application/json; charset=utf-8

{
  "id": "261713960460353536",
  "orderNumber": "#00000008",
  "status": "pending"
}
```
