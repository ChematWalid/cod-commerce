# GET /orders/returns/:id

### One return

```http
GET http://localhost:3100/orders/returns/261737671724892160
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 200
content-type: application/json; charset=utf-8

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
```

### Another business: 404

```http
GET http://localhost:3100/orders/returns/261737671724892160
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 404
content-type: application/json; charset=utf-8

{
  "statusCode": 404,
  "code": "returns.not-found",
  "message": "Order or return not found."
}
```
