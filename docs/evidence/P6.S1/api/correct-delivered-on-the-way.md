# POST /orders/tracking/:id/correct-end, delivered to on the way

The carrier reported the delivery and has been silent for 20 days, a date set by one SQL statement. Staff may correct it, with a reason.

### Without a reason: 422

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_MOVING>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_MOVING>",
  "to": "on_the_way"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"7b-JemYV5jiMxO4O8ItZWGApleqack"
date: Mon, 28 Dec 2026 10:40:09 GMT

{
  "statusCode": 422,
  "code": "tracking.correction-reason-required",
  "message": "Say why the delivery company's report is wrong."
}
```

### Still on its way, with a reason

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_MOVING>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_MOVING>",
  "to": "on_the_way",
  "reason": "The buyer has nothing"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"5bf-NUu+lBPOdd6mUVI9r5y97j2JJiU"
date: Mon, 28 Dec 2026 10:40:09 GMT

{
  "id": "<ORDER_MOVING>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000015",
  "status": "Shipped",
  "customerName": "Nour Haddad",
  "phoneE164": "+213555010009",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 3000,
  "products": [
    {
      "label": "Synthetic wallet",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Elogistia Alger",
    "system": "elogistia"
  },
  "trackingNumber": "ELO-SYN0002",
  "trackingStatus": "in-transit",
  "rawTrackingStatus": "Livrée",
  "trackingStatusSince": "2026-12-28T10:38:52.000Z",
  "dispatchedAt": "2026-12-28T10:38:51.683Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": false,
  "carrierDeletedAt": null,
  "labelStatus": null,
  "address": "1 Rue Didouche Mourad",
  "buyerNote": null,
  "check": null,
  "history": [
    {
      "status": "in-desk",
      "rawStatus": "Ramassée",
      "occurredAt": "2026-12-28T10:38:51.000Z",
      "source": "carrier",
      "seconds": 1
    },
    {
      "status": "in-transit",
      "rawStatus": "En transit",
      "occurredAt": "2026-12-28T10:38:52.000Z",
      "source": "carrier",
      "seconds": 1
    },
    {
      "status": "delivered",
      "rawStatus": "Livrée",
      "occurredAt": "2026-12-28T10:38:53.000Z",
      "source": "carrier",
      "seconds": null
    }
  ],
  "notes": [],
  "end": null,
  "corrections": [
    {
      "from": "delivered",
      "to": "on_the_way",
      "source": "staff",
      "by": "Demo Owner",
      "note": "The buyer has nothing",
      "countedSince": [],
      "correctedAt": "2026-12-28T10:40:09.396Z"
    }
  ],
  "isEndRepeated": false,
  "canUpdateStatus": false,
  "canDeliver": true,
  "canReturn": true,
  "canMarkLost": true,
  "unheard": null,
  "canCloseOrder": false,
  "canPrint": true,
  "canUndispatch": false,
  "canValidate": false,
  "canRefresh": true
}
```

### The figures: shipped again, and the cash is expected by a new payment

```console
$ select the order, its payments, returns, stock movements and stock
order: Shipped, in Vendure Shipped
payments: Cancelled, Authorized
returns: none
stock movements: order_dispatched shelf out 1
stock: 4 on the shelf, 0 damaged, 0 reserved
```

### The carrier was asked again and repeats its old word: the parcel stays on its way

```http
GET http://127.0.0.1:23100/orders/tracking/<ORDER_MOVING>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5bf-NUu+lBPOdd6mUVI9r5y97j2JJiU"
date: Mon, 28 Dec 2026 10:45:02 GMT

{
  "id": "<ORDER_MOVING>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000015",
  "status": "Shipped",
  "customerName": "Nour Haddad",
  "phoneE164": "+213555010009",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 3000,
  "products": [
    {
      "label": "Synthetic wallet",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Elogistia Alger",
    "system": "elogistia"
  },
  "trackingNumber": "ELO-SYN0002",
  "trackingStatus": "in-transit",
  "rawTrackingStatus": "Livrée",
  "trackingStatusSince": "2026-12-28T10:38:52.000Z",
  "dispatchedAt": "2026-12-28T10:38:51.683Z",
  "late": false,
  "payoutState": null,
  "hasCourierNotes": false,
  "carrierDeletedAt": null,
  "labelStatus": null,
  "address": "1 Rue Didouche Mourad",
  "buyerNote": null,
  "check": null,
  "history": [
    {
      "status": "in-desk",
      "rawStatus": "Ramassée",
      "occurredAt": "2026-12-28T10:38:51.000Z",
      "source": "carrier",
      "seconds": 1
    },
    {
      "status": "in-transit",
      "rawStatus": "En transit",
      "occurredAt": "2026-12-28T10:38:52.000Z",
      "source": "carrier",
      "seconds": 1
    },
    {
      "status": "delivered",
      "rawStatus": "Livrée",
      "occurredAt": "2026-12-28T10:38:53.000Z",
      "source": "carrier",
      "seconds": null
    }
  ],
  "notes": [],
  "end": null,
  "corrections": [
    {
      "from": "delivered",
      "to": "on_the_way",
      "source": "staff",
      "by": "Demo Owner",
      "note": "The buyer has nothing",
      "countedSince": [],
      "correctedAt": "2026-12-28T10:40:09.396Z"
    }
  ],
  "isEndRepeated": false,
  "canUpdateStatus": false,
  "canDeliver": true,
  "canReturn": true,
  "canMarkLost": true,
  "unheard": null,
  "canCloseOrder": false,
  "canPrint": true,
  "canUndispatch": false,
  "canValidate": false,
  "canRefresh": true
}
```

