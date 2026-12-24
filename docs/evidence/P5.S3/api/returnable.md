# GET /orders/:id/returnable

### What can still come back of a delivered order

```http
GET http://localhost:3100/orders/261713940734541824/returnable
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 200
content-type: application/json; charset=utf-8

{
  "status": "ok",
  "items": [
    {
      "itemId": "261713940738736128",
      "productId": "1",
      "variantId": "1",
      "label": "قميص قطني تجريبي - أحمر / S",
      "ordered": 2,
      "left": 2,
      "suggested": 0
    },
    {
      "itemId": "261713940742930432",
      "productId": "4",
      "variantId": "7",
      "label": "قارورة ماء تجريبية",
      "ordered": 1,
      "left": 1,
      "suggested": 0
    }
  ]
}
```

### What can still come back of a delivered order

```http
GET http://localhost:3100/orders/261713940734541824/returnable
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 200
content-type: application/json; charset=utf-8

{
  "status": "ok",
  "items": [
    {
      "itemId": "261713940738736128",
      "productId": "1",
      "variantId": "1",
      "label": "قميص قطني تجريبي - أحمر / S",
      "ordered": 2,
      "left": 1,
      "suggested": 0
    },
    {
      "itemId": "261713940742930432",
      "productId": "4",
      "variantId": "7",
      "label": "قارورة ماء تجريبية",
      "ordered": 1,
      "left": 1,
      "suggested": 0
    }
  ]
}
```
