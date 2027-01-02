# POST /orders/tracking/:id/lost

Marks a parcel lost, with a reason and a day. Needs `orders.parcels.mark-lost`.

### A member who sees the parcel, without the key: 403

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_LOST>/lost
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "reason": "The van was robbed",
  "lostAt": "2027-01-02"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"92-JWJry7ep4/Y+nplunSEyuTnW4Jw"
date: Sat, 02 Jan 2027 09:55:03 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:55:03.063Z",
  "path": "/orders/tracking/<ORDER_LOST>/lost"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_LOST>/lost
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "reason": "The van was robbed",
  "lostAt": "2027-01-02"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"55-/O8Iekn5HUL6iaf6X36gfBDMcSs"
date: Sat, 02 Jan 2027 09:55:03 GMT

{
  "statusCode": 404,
  "code": "tracking.parcel-not-found",
  "message": "Shipment not found."
}
```

### Nothing changed yet

```console
$ select the order, its payments, returns, stock movements and stock
order: Shipped, in Vendure Shipped
payments: Authorized
returns: none
stock movements: order_dispatched shelf out 1
stock: 4 on the shelf, 0 damaged, 0 reserved
```

### The owner marks it lost

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_LOST>/lost
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "reason": "The van was robbed",
  "lostAt": "2027-01-02"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"56c-Ad2TRb6jJtIbYvngyYCv5ByfIPA"
date: Sat, 02 Jan 2027 09:55:03 GMT

{
  "id": "<ORDER_LOST>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000006",
  "status": "Returned",
  "customerName": "Karim Messaoudi",
  "phoneE164": "+213555010000",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 0,
  "orderTotal": 3000,
  "products": [
    {
      "label": "Synthetic lantern",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Ends courier",
    "system": "private-courier"
  },
  "trackingNumber": "#00000006",
  "trackingStatus": "lost",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2027-01-02T09:55:03.426Z",
  "dispatchedAt": "2027-01-02T09:53:54.094Z",
  "late": false,
  "hasCourierNotes": false,
  "saysPartlyAccepted": false,
  "payoutState": null,
  "carrierDeletedAt": null,
  "labelStatus": null,
  "address": "1 Rue Didouche Mourad",
  "buyerNote": null,
  "check": null,
  "acceptance": null,
  "history": [
    {
      "status": "lost",
      "rawStatus": null,
      "occurredAt": "2027-01-02T09:55:03.426Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "end": {
    "id": "265055280880947200",
    "end": "lost",
    "stageBefore": "to-desk",
    "endedAt": "2027-01-02T09:55:03.426Z",
    "source": "staff",
    "reason": "The van was robbed",
    "isDisputed": false,
    "correction": "free",
    "correctableFrom": null,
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
  "canRecordAcceptance": false,
  "canCloseOrder": false,
  "canPrint": true,
  "canUndispatch": false,
  "canValidate": false,
  "canRefresh": true
}
```

### The figures: no return opens, and the unit left the carrier as a loss

```console
$ select the order, its payments, returns, stock movements and stock
order: Returned, in Vendure Returned, lost
payments: Cancelled
returns: none
stock movements: order_dispatched shelf out 1, parcel_lost carrier out 1
stock: 4 on the shelf, 0 damaged, 0 reserved
```

### Marked again: 409

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_LOST>/lost
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "reason": "The van was robbed",
  "lostAt": "2027-01-02"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"61-9SE92j1pUE61MZp/nghmPsODOGc"
date: Sat, 02 Jan 2027 09:55:03 GMT

{
  "statusCode": 409,
  "code": "tracking.parcel-finished",
  "message": "This shipment has already ended."
}
```

