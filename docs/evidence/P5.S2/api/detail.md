# GET /orders/tracking/:id

One parcel: the row, address, history, notes and what may be done.

### A parcel out for delivery with a courier's note

```http
GET http://127.0.0.1:23100/orders/tracking/261385619421270016
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5ad-zpBezWDsyNpojK517Hc47Do4n1Q"

{
  "id": "261385619421270016",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000008",
  "status": "Shipped",
  "customerName": "Amel Zerrouki",
  "phoneE164": "+213555010007",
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
  "trackingNumber": "#00000008",
  "trackingStatus": "out-for-delivery",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2026-12-23T06:53:20.456Z",
  "dispatchedAt": "2026-12-23T06:53:16.776Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": true,
  "labelStatus": null,
  "address": "2 Chemin Cheikh Bachir",
  "buyerNote": null,
  "history": [
    {
      "status": "in-desk",
      "rawStatus": null,
      "occurredAt": "2026-12-23T06:53:20.188Z",
      "source": "staff",
      "seconds": 0
    },
    {
      "status": "in-transit",
      "rawStatus": null,
      "occurredAt": "2026-12-23T06:53:20.281Z",
      "source": "staff",
      "seconds": 0
    },
    {
      "status": "arrived-at-province",
      "rawStatus": null,
      "occurredAt": "2026-12-23T06:53:20.369Z",
      "source": "staff",
      "seconds": 0
    },
    {
      "status": "out-for-delivery",
      "rawStatus": null,
      "occurredAt": "2026-12-23T06:53:20.456Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [
    {
      "text": "الزبون لا يرد، سأعيد المحاولة غدا صباحا",
      "driverPhone": "+213661000001",
      "occurredAt": "2026-12-23T06:53:34.537Z"
    }
  ],
  "canUpdateStatus": true,
  "canDeliver": true,
  "canUndispatch": false,
  "canValidate": false,
  "canPrint": true,
  "canRefresh": true
}
```

### Another business's parcel: 404

```http
GET http://127.0.0.1:23100/orders/tracking/261385619421270016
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

