# POST /orders/returns/process/:id

### What arrived

```http
POST http://localhost:3100/orders/returns/process/261713948946989056
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{
  "products": [
    {
      "variantId": "1",
      "totalQuantity": 1,
      "damageQuantity": 0
    }
  ]
}

HTTP 200
content-type: application/json; charset=utf-8

{
  "id": "261713948946989056",
  "lines": [
    {
      "productId": "1",
      "variantId": "1",
      "restockQty": 1,
      "damagedQty": 0,
      "missingQty": 0
    }
  ]
}
```

### Already processed

```http
POST http://localhost:3100/orders/returns/process/261713948946989056
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{
  "products": [
    {
      "variantId": "1",
      "totalQuantity": 1,
      "damageQuantity": 0
    }
  ]
}

HTTP 409
content-type: application/json; charset=utf-8

{
  "statusCode": 409,
  "code": "returns.already-processed",
  "message": "This return is already processed."
}
```
