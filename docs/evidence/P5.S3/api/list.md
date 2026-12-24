# GET /orders/returns

### The returns of one order

```http
GET http://localhost:3100/orders/returns?q=%2300000005&view=all
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 200
content-type: application/json; charset=utf-8

{
  "items": [
    {
      "id": "261713948946989056",
      "codOrderId": "261713940734541824",
      "storeId": "261713474734784512",
      "kind": "after-delivery",
      "openedAt": "2026-12-24T04:37:47.839Z",
      "processedAt": null,
      "trackingNumber": "XT-261713942772973569",
      "cancellable": true,
      "carrier": {
        "name": "Recorder apimy12m1lq",
        "system": "test-exchange"
      },
      "orderNumber": "#00000005",
      "customerName": "Amina Recorder apimy12m1lq",
      "phoneE164": "+213555123456",
      "wilayaCode": "16",
      "items": [
        {
          "productId": "1",
          "variantId": "1",
          "label": "قميص قطني تجريبي - أحمر / S",
          "quantity": 1
        }
      ],
      "result": null
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTI0VDA0OjM3OjQ3LjgzOTAwMFoiLCIyNjE3MTM5NDg5NDY5ODkwNTYiXQ",
    "endCursor": "WyIyMDI2LTEyLTI0VDA0OjM3OjQ3LjgzOTAwMFoiLCIyNjE3MTM5NDg5NDY5ODkwNTYiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```
