# GET /orders/tracking/:id of a parcel the carrier no longer has

The merchant deleted it on the carrier's own site. The poller has heard "no such parcel" several times, and hears it once more.

### Before the last answer: still followed

```http
GET http://127.0.0.1:23100/orders/tracking/261911321388257280
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3ce-Jl4ra6Pteq/V8eLnHwbp5lqZqtk"

{
  "id": "261911321388257280",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000004",
  "status": "Shipped",
  "customerName": "Yacine Brahimi",
  "phoneE164": "+213555123456",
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
    "name": "DHD Alger",
    "system": "dhd"
  },
  "trackingNumber": "ECO-SYN0003",
  "trackingStatus": "to-desk",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2026-12-24T17:42:19.997Z",
  "dispatchedAt": "2026-12-24T17:42:15.570Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": false,
  "carrierDeletedAt": null,
  "labelStatus": null,
  "address": "1 Rue Didouche",
  "buyerNote": null,
  "history": [
    {
      "status": "to-desk",
      "rawStatus": null,
      "occurredAt": "2026-12-24T17:42:19.997Z",
      "source": "carrier",
      "seconds": null
    }
  ],
  "notes": [],
  "canUpdateStatus": false,
  "canDeliver": false,
  "canCloseOrder": false,
  "canUndispatch": true,
  "canValidate": false,
  "canPrint": true,
  "canRefresh": true
}
```

### After it: no longer at the carrier, and not asked for again

```http
GET http://127.0.0.1:23100/orders/tracking/261911321388257280
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3e4-JDVsk4X2U+7QLqTFE3XLa7C5aWI"

{
  "id": "261911321388257280",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000004",
  "status": "Shipped",
  "customerName": "Yacine Brahimi",
  "phoneE164": "+213555123456",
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
    "name": "DHD Alger",
    "system": "dhd"
  },
  "trackingNumber": "ECO-SYN0003",
  "trackingStatus": "to-desk",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2026-12-24T17:42:19.997Z",
  "dispatchedAt": "2026-12-24T17:42:15.570Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": false,
  "carrierDeletedAt": "2026-12-24T17:45:00.141Z",
  "labelStatus": null,
  "address": "1 Rue Didouche",
  "buyerNote": null,
  "history": [
    {
      "status": "to-desk",
      "rawStatus": null,
      "occurredAt": "2026-12-24T17:42:19.997Z",
      "source": "carrier",
      "seconds": null
    }
  ],
  "notes": [],
  "canUpdateStatus": false,
  "canDeliver": false,
  "canCloseOrder": false,
  "canUndispatch": true,
  "canValidate": false,
  "canPrint": true,
  "canRefresh": true
}
```

