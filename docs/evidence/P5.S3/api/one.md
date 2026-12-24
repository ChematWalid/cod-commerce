# GET /orders/returns/:id

### One return

```http
GET http://localhost:3100/orders/returns/261713948946989056
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 200
content-type: application/json; charset=utf-8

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
```

### Another business: 404

```http
GET http://localhost:3100/orders/returns/261713948946989056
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
