# POST /orders/tracking/refresh with an Ecotrack account

Asks the carrier where the parcels are now, through the same events as the scheduled poll.

### Ask: 202

```http
POST http://127.0.0.1:23100/orders/tracking/refresh
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261911315855970304",
    "261911317772767232",
    "261911319622455296",
    "261911321388257280"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"dc-ibZ2k2TarGoZpo86h5ekxoVg2Uc"

{
  "batchId": "261911410328473600",
  "results": [
    {
      "id": "261911315855970304",
      "status": "open"
    },
    {
      "id": "261911317772767232",
      "status": "open"
    },
    {
      "id": "261911319622455296",
      "status": "open"
    },
    {
      "id": "261911321388257280",
      "status": "open"
    }
  ]
}
```

### Every order is done

```http
GET http://127.0.0.1:23100/orders/tracking/actions/261911410328473600
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"dc-TCT24NzvYUMkukrZE4HOEFwshGI"

{
  "batchId": "261911410328473600",
  "results": [
    {
      "id": "261911315855970304",
      "status": "done"
    },
    {
      "id": "261911317772767232",
      "status": "done"
    },
    {
      "id": "261911319622455296",
      "status": "done"
    },
    {
      "id": "261911321388257280",
      "status": "done"
    }
  ]
}
```

### One parcel afterwards

```http
GET http://127.0.0.1:23100/orders/tracking/261911315855970304
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4c4-ACY0GgcGnX1eZJED/9xvTkJ4RUE"

{
  "id": "261911315855970304",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000001",
  "status": "Shipped",
  "customerName": "Nour Belaid",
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
  "trackingNumber": "ECO-SYN0001",
  "trackingStatus": "out-for-delivery",
  "rawTrackingStatus": "en livraison",
  "trackingStatusSince": "2026-12-24T17:42:26.321Z",
  "dispatchedAt": "2026-12-24T17:42:13.268Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": true,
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
      "seconds": 6
    },
    {
      "status": "out-for-delivery",
      "rawStatus": "en livraison",
      "occurredAt": "2026-12-24T17:42:26.321Z",
      "source": "carrier",
      "seconds": null
    }
  ],
  "notes": [
    {
      "text": "Synthetic remark: Sorting centre",
      "driverPhone": null,
      "occurredAt": "2026-12-23T08:30:00.000Z"
    }
  ],
  "canUpdateStatus": false,
  "canDeliver": false,
  "canCloseOrder": false,
  "canUndispatch": false,
  "canValidate": false,
  "canPrint": true,
  "canRefresh": true
}
```

