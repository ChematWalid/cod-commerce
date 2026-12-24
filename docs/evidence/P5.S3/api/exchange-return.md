# POST /orders/:id/exchange/process-return

### What the courier brought back

```http
POST http://localhost:3100/orders/261713960460353536/exchange/process-return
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
  "id": "261713960481325056",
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
