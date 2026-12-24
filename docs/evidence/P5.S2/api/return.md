# POST /orders/return/:id

The parcel came back: the order is Returned and restocked.

### Return

```http
POST http://127.0.0.1:23100/orders/return/261706794378727424
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"3d4-DS4N826VjC0WtIztOOsGz/8AlW8"

{
  "id": "261706794378727424",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000002",
  "status": "Returned",
  "customerName": "Karim Messaoudi",
  "phoneE164": "+213555010001",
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
  "trackingNumber": "#00000002",
  "trackingStatus": "returned",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2026-12-24T04:09:33.887Z",
  "dispatchedAt": "2026-12-24T04:09:30.410Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": false,
  "labelStatus": null,
  "address": "14 Boulevard Zirout Youcef",
  "buyerNote": null,
  "history": [
    {
      "status": "returned",
      "rawStatus": null,
      "occurredAt": "2026-12-24T04:09:33.887Z",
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

### Another business's parcel: 404

```http
POST http://127.0.0.1:23100/orders/return/261706805057425408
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

