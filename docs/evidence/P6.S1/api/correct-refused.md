# POST /orders/tracking/:id/correct-end, refused

The carrier reported this end itself. Staff may correct it once the carrier has said nothing new for the number of days in Status customization.

### The parcel says from which day a correction is possible: 14 days after the last report

```http
GET http://127.0.0.1:23100/orders/tracking/<ORDER_REPORTED>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"66e-GPes0/aT5D5NENDf8CHS71+fstI"
date: Sat, 02 Jan 2027 09:55:09 GMT

{
  "id": "<ORDER_REPORTED>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000013",
  "status": "Delivered",
  "customerName": "Nour Amrani",
  "phoneE164": "+213555010007",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 3000,
  "orderTotal": 3000,
  "products": [
    {
      "label": "Synthetic rug",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Elogistia Alger",
    "system": "elogistia"
  },
  "trackingNumber": "ELO-SYN0003",
  "trackingStatus": "delivered",
  "rawTrackingStatus": "Livrée",
  "trackingStatusSince": "2027-01-02T09:54:00.000Z",
  "dispatchedAt": "2027-01-02T09:53:58.552Z",
  "late": false,
  "hasCourierNotes": false,
  "saysPartlyAccepted": false,
  "payoutState": "awaiting",
  "carrierDeletedAt": null,
  "labelStatus": null,
  "address": "1 Rue Didouche Mourad",
  "buyerNote": null,
  "check": null,
  "acceptance": null,
  "history": [
    {
      "status": "in-desk",
      "rawStatus": "Ramassée",
      "occurredAt": "2027-01-02T09:53:58.000Z",
      "source": "carrier",
      "seconds": 1
    },
    {
      "status": "in-transit",
      "rawStatus": "En transit",
      "occurredAt": "2027-01-02T09:53:59.000Z",
      "source": "carrier",
      "seconds": 1
    },
    {
      "status": "delivered",
      "rawStatus": "Livrée",
      "occurredAt": "2027-01-02T09:54:00.000Z",
      "source": "carrier",
      "seconds": null
    }
  ],
  "notes": [],
  "end": {
    "id": "<END_OF_REPORTED>",
    "end": "delivered",
    "stageBefore": "in-transit",
    "endedAt": "2027-01-02T09:54:00.000Z",
    "source": "carrier",
    "reason": null,
    "isDisputed": false,
    "correction": null,
    "correctableFrom": "2027-01-16",
    "mayBeLost": true,
    "countedSince": []
  },
  "corrections": [],
  "isEndRepeated": false,
  "canUpdateStatus": false,
  "canDeliver": false,
  "canReturn": false,
  "canMarkLost": false,
  "unheard": null,
  "canRecordAcceptance": true,
  "canCloseOrder": false,
  "canPrint": true,
  "canUndispatch": false,
  "canValidate": false,
  "canRefresh": true
}
```

### Before that day: 409

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_REPORTED>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_REPORTED>",
  "to": "on_the_way",
  "reason": "The buyer has nothing"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"e8-vrCypmmG5zVob6CA3Finrueu+so"
date: Sat, 02 Jan 2027 09:55:09 GMT

{
  "statusCode": 409,
  "code": "tracking.end-is-the-carriers",
  "message": "The delivery company reported this end itself. It can be corrected once the company says otherwise, or has said nothing new for the number of days in the settings."
}
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_REPORTED>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_REPORTED>",
  "to": "on_the_way",
  "reason": "The buyer has nothing"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"99-U7JZduU6oU5ijLPCSjsr68FC3r8"
date: Sat, 02 Jan 2027 09:55:10 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:55:10.387Z",
  "path": "/orders/tracking/<ORDER_REPORTED>/correct-end"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_REPORTED>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_REPORTED>",
  "to": "on_the_way",
  "reason": "The buyer has nothing"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"55-/O8Iekn5HUL6iaf6X36gfBDMcSs"
date: Sat, 02 Jan 2027 09:55:10 GMT

{
  "statusCode": 404,
  "code": "tracking.parcel-not-found",
  "message": "Shipment not found."
}
```

### Nothing changed

```console
$ select the order, its payments, returns, stock movements and stock
order: Delivered, in Vendure Delivered
payments: Settled
returns: none
stock movements: order_dispatched shelf out 1
stock: 4 on the shelf, 0 damaged, 0 reserved
```

