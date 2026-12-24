# POST /webhooks/:provider/:accountKey

A status update signed with the account's webhook secret. The worker applies it to the parcel with that tracking number.

### A wrong signature: 401, nothing stored

```http
POST http://127.0.0.1:23100/webhooks/yalidine/<WEBHOOK_KEY_OK>
Content-Type: application/json
X-YALIDINE-SIGNATURE: [REDACTED]

{
  "type": "parcel_status_updated",
  "events": [
    {
      "event_id": "evt-1",
      "occurred_at": "2026-12-24 04:49:07",
      "data": {
        "tracking": "yal-SYN0001",
        "status": "Sorti en livraison"
      }
    }
  ]
}

HTTP/1.1 401 Unauthorized

```

### Signed: 200

```http
POST http://127.0.0.1:23100/webhooks/yalidine/<WEBHOOK_KEY_OK>
Content-Type: application/json
X-YALIDINE-SIGNATURE: [REDACTED]

{
  "type": "parcel_status_updated",
  "events": [
    {
      "event_id": "evt-1",
      "occurred_at": "2026-12-24 04:49:07",
      "data": {
        "tracking": "yal-SYN0001",
        "status": "Sorti en livraison"
      }
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"15-TUiEn6D2kXycV+2VhoDpoeciOCs"

{
  "status": "accepted"
}
```

### The same again: 200, applied once

```http
POST http://127.0.0.1:23100/webhooks/yalidine/<WEBHOOK_KEY_OK>
Content-Type: application/json
X-YALIDINE-SIGNATURE: [REDACTED]

{
  "type": "parcel_status_updated",
  "events": [
    {
      "event_id": "evt-1",
      "occurred_at": "2026-12-24 04:49:07",
      "data": {
        "tracking": "yal-SYN0001",
        "status": "Sorti en livraison"
      }
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"15-TUiEn6D2kXycV+2VhoDpoeciOCs"

{
  "status": "accepted"
}
```

### The parcel after it

```http
GET http://127.0.0.1:23100/orders/tracking/261701690309218304
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3da-v7GE0X09pEnXNhb4iZX3O3XAVeA"

{
  "id": "261701690309218304",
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
    "name": "Yalidine Alger",
    "system": "yalidine"
  },
  "trackingNumber": "yal-SYN0001",
  "trackingStatus": "out-for-delivery",
  "rawTrackingStatus": "Sorti en livraison",
  "trackingStatusSince": "2026-12-24T03:49:07.000Z",
  "dispatchedAt": "2026-12-24T03:49:05.534Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": false,
  "labelStatus": null,
  "address": "1 Rue Didouche",
  "buyerNote": null,
  "history": [
    {
      "status": "out-for-delivery",
      "rawStatus": "Sorti en livraison",
      "occurredAt": "2026-12-24T03:49:07.000Z",
      "source": "carrier",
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

