# GET /orders/returns/scan

### A scanned order number

```http
GET http://localhost:3100/orders/returns/scan?code=%2300000005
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
  ]
}
```

### Nothing waiting

```http
GET http://localhost:3100/orders/returns/scan?code=%2300000006
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 409
content-type: application/json; charset=utf-8

{
  "statusCode": 409,
  "code": "returns.nothing-waiting",
  "message": "Nothing is waiting for this order. If the goods came back, open a return from its page."
}
```
