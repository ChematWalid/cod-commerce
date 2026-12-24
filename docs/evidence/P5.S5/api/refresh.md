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
    "261856710652596224",
    "261856713039155200",
    "261856715320856576"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"b0-ENucNqg1YujQGbapl+4aesf7vE0"

{
  "batchId": "261856766772383744",
  "results": [
    {
      "id": "261856710652596224",
      "status": "open"
    },
    {
      "id": "261856713039155200",
      "status": "open"
    },
    {
      "id": "261856715320856576",
      "status": "open"
    }
  ]
}
```

### Every order is done

```http
GET http://127.0.0.1:23100/orders/tracking/actions/261856766772383744
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b0-9x7wwDbFq5H9Ov/mTQc/AthPAg8"

{
  "batchId": "261856766772383744",
  "results": [
    {
      "id": "261856710652596224",
      "status": "done"
    },
    {
      "id": "261856713039155200",
      "status": "done"
    },
    {
      "id": "261856715320856576",
      "status": "done"
    }
  ]
}
```

### One parcel afterwards

```http
GET http://127.0.0.1:23100/orders/tracking/261856710652596224
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4ac-VLT7opO7q92JpEvmjuQ2sz7K3+c"

{
  "id": "261856710652596224",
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
  "trackingNumber": "ECO-SYN0003",
  "trackingStatus": "out-for-delivery",
  "rawTrackingStatus": "en livraison",
  "trackingStatusSince": "2026-12-24T14:05:18.283Z",
  "dispatchedAt": "2026-12-24T14:05:13.477Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": true,
  "labelStatus": null,
  "address": "1 Rue Didouche",
  "buyerNote": null,
  "history": [
    {
      "status": "to-desk",
      "rawStatus": null,
      "occurredAt": "2026-12-24T14:05:14.939Z",
      "source": "carrier",
      "seconds": 3
    },
    {
      "status": "out-for-delivery",
      "rawStatus": "en livraison",
      "occurredAt": "2026-12-24T14:05:18.283Z",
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

