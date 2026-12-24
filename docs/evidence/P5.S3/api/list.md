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
      "id": "261737671724892160",
      "codOrderId": "261737664330334208",
      "storeId": "261737297869799424",
      "kind": "after-delivery",
      "openedAt": "2026-12-24T06:12:03.790Z",
      "processedAt": null,
      "trackingNumber": "XT-261737665961918465",
      "cancellable": true,
      "carrier": {
        "name": "Recorder apimy15za8x",
        "system": "test-exchange"
      },
      "orderNumber": "#00000005",
      "customerName": "Amina Recorder apimy15za8x",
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
    "startCursor": "WyIyMDI2LTEyLTI0VDA2OjEyOjAzLjc5MDAwMFoiLCIyNjE3Mzc2NzE3MjQ4OTIxNjAiXQ",
    "endCursor": "WyIyMDI2LTEyLTI0VDA2OjEyOjAzLjc5MDAwMFoiLCIyNjE3Mzc2NzE3MjQ4OTIxNjAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```
