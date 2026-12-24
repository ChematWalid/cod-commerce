# POST /orders/deliver/:id

Delivered and paid, for good (`orders.mark-delivered`).

### Deliver

```http
POST http://127.0.0.1:23100/orders/deliver/261385586424680448
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"3b8-BkrMF5ObQkzcuC1WYzQgfsNbGUU"

{
  "id": "261385586424680448",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000001",
  "status": "Delivered",
  "customerName": "Nour Belaid",
  "phoneE164": "+213555010000",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 3700,
  "products": [
    {
      "label": "قميص كتان للدفع عند الاستلام - صغير",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Centre courier",
    "system": "private-courier"
  },
  "trackingNumber": "#00000001",
  "trackingStatus": "delivered",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2026-12-23T06:53:22.391Z",
  "dispatchedAt": "2026-12-23T06:53:16.761Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": false,
  "labelStatus": null,
  "address": "1 Rue Didouche Mourad",
  "buyerNote": null,
  "history": [
    {
      "status": "delivered",
      "rawStatus": null,
      "occurredAt": "2026-12-23T06:53:22.391Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "canUpdateStatus": false,
  "canDeliver": false,
  "canUndispatch": false,
  "canValidate": false,
  "canPrint": true,
  "canRefresh": true
}
```

### Again: nothing moves a finished parcel

```http
POST http://127.0.0.1:23100/orders/deliver/261385586424680448
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"70-VIdj6o64pAxmkqj1or8mhbh7ymE"

{
  "statusCode": 409,
  "code": "tracking.parcel-finished",
  "message": "This shipment is already delivered or returned."
}
```

### Another business's parcel: 404

```http
POST http://127.0.0.1:23100/orders/deliver/261385610390933504
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"55-/O8Iekn5HUL6iaf6X36gfBDMcSs"

{
  "statusCode": 404,
  "code": "tracking.parcel-not-found",
  "message": "Shipment not found."
}
```

