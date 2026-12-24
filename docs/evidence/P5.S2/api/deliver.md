# POST /orders/deliver/:id

Delivered and paid, for good (`orders.mark-delivered`).

### Deliver

```http
POST http://127.0.0.1:23100/orders/deliver/261706792172523520
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"3ce-0c5ouC8PP4WXQvcD38Hx9Duorag"

{
  "id": "261706792172523520",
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
  "trackingStatusSince": "2026-12-24T04:09:32.611Z",
  "dispatchedAt": "2026-12-24T04:09:30.529Z",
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
      "occurredAt": "2026-12-24T04:09:32.611Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "canUpdateStatus": false,
  "canDeliver": false,
  "canCloseOrder": false,
  "canUndispatch": false,
  "canValidate": false,
  "canPrint": true,
  "canRefresh": true
}
```

### Again: nothing moves a finished parcel

```http
POST http://127.0.0.1:23100/orders/deliver/261706792172523520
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
POST http://127.0.0.1:23100/orders/deliver/261706805057425408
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

### An order left Confirmed though its parcel is delivered follows it

```http
POST http://127.0.0.1:23100/orders/deliver/261706798682083328
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"3d3-YOUeXr7eF11gcQWkcwxMglSzKXk"

{
  "id": "261706798682083328",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000004",
  "status": "Delivered",
  "customerName": "Nadia Cherif",
  "phoneE164": "+213555010003",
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
  "trackingNumber": "#00000004",
  "trackingStatus": "delivered",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2026-12-24T04:09:32.955Z",
  "dispatchedAt": "2026-12-24T04:09:30.199Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": false,
  "labelStatus": null,
  "address": "27 Rue Larbi Ben M’hidi",
  "buyerNote": null,
  "history": [
    {
      "status": "delivered",
      "rawStatus": null,
      "occurredAt": "2026-12-24T04:09:32.955Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "canUpdateStatus": false,
  "canDeliver": false,
  "canCloseOrder": false,
  "canUndispatch": false,
  "canValidate": false,
  "canPrint": true,
  "canRefresh": true
}
```

