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
