# POST /webhooks/zr-express/:accountKey

A status update signed over its id, its time and its body with the account's webhook secret. The worker applies it to the parcel with that tracking number.

### A wrong signature: 401, nothing stored

```http
POST http://127.0.0.1:23100/webhooks/zr-express/<WEBHOOK_KEY_ZR>
Content-Type: application/json
svix-id: msg_synthetic_0001
svix-timestamp: 1798118847
svix-signature: [REDACTED]

{
  "eventType": "parcel.state.updated",
  "occurredAt": "2026-12-24T13:27:27.233Z",
  "data": {
    "trackingNumber": "ZR-SYN0001",
    "state": {
      "name": "sortie_en_livraison"
    },
    "isReturn": false,
    "lastStateUpdateAt": "2026-12-24T13:27:27.233Z"
  }
}

HTTP/1.1 401 Unauthorized

```

### Signed: 200

```http
POST http://127.0.0.1:23100/webhooks/zr-express/<WEBHOOK_KEY_ZR>
Content-Type: application/json
svix-id: msg_synthetic_0001
svix-timestamp: 1798118847
svix-signature: [REDACTED]

{
  "eventType": "parcel.state.updated",
  "occurredAt": "2026-12-24T13:27:27.233Z",
  "data": {
    "trackingNumber": "ZR-SYN0001",
    "state": {
      "name": "sortie_en_livraison"
    },
    "isReturn": false,
    "lastStateUpdateAt": "2026-12-24T13:27:27.233Z"
  }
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
POST http://127.0.0.1:23100/webhooks/zr-express/<WEBHOOK_KEY_ZR>
Content-Type: application/json
svix-id: msg_synthetic_0001
svix-timestamp: 1798118847
svix-signature: [REDACTED]

{
  "eventType": "parcel.state.updated",
  "occurredAt": "2026-12-24T13:27:27.233Z",
  "data": {
    "trackingNumber": "ZR-SYN0001",
    "state": {
      "name": "sortie_en_livraison"
    },
    "isReturn": false,
    "lastStateUpdateAt": "2026-12-24T13:27:27.233Z"
  }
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
GET http://127.0.0.1:23100/orders/tracking/261847231202594816
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3ed-zhsDtbonVhNw0Df7H8vqmu+AQUE"

{
  "id": "261847231202594816",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000002",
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
    "name": "ZR Alger",
    "system": "zr-express"
  },
  "trackingNumber": "ZR-SYN0001",
  "trackingStatus": "out-for-delivery",
  "rawTrackingStatus": "sortie_en_livraison",
  "trackingStatusSince": "2026-12-24T13:27:27.233Z",
  "dispatchedAt": "2026-12-24T13:27:25.097Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": false,
  "labelStatus": null,
  "address": "1 Rue Didouche",
  "buyerNote": null,
  "history": [
    {
      "status": "out-for-delivery",
      "rawStatus": "sortie_en_livraison",
      "occurredAt": "2026-12-24T13:27:27.233Z",
      "source": "carrier",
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

