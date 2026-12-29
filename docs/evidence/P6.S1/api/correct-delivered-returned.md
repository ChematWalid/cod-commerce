# POST /orders/tracking/:id/correct-end, delivered to returned

Staff said delivered; the parcel came back. Needs `orders.parcels.correct-end`.

### Marked delivered

```http
POST http://127.0.0.1:23100/orders/deliver/<ORDER_SWAPPED>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"517-kh9JnDEmN92vYWgwxCpZ4YgbpF8"
date: Tue, 29 Dec 2026 05:25:04 GMT

{
  "id": "<ORDER_SWAPPED>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000008",
  "status": "Delivered",
  "customerName": "Nadia Cherif",
  "phoneE164": "+213555010002",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 3000,
  "products": [
    {
      "label": "Synthetic blanket",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Ends courier",
    "system": "private-courier"
  },
  "trackingNumber": "#00000008",
  "trackingStatus": "delivered",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2026-12-29T05:25:04.024Z",
  "dispatchedAt": "2026-12-29T05:23:52.218Z",
  "late": false,
  "hasCourierNotes": false,
  "payoutState": "awaiting",
  "carrierDeletedAt": null,
  "labelStatus": null,
  "address": "1 Rue Didouche Mourad",
  "buyerNote": null,
  "check": null,
  "history": [
    {
      "status": "delivered",
      "rawStatus": null,
      "occurredAt": "2026-12-29T05:25:04.024Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "end": {
    "id": "<END_OF_SWAPPED>",
    "end": "delivered",
    "stageBefore": "to-desk",
    "endedAt": "2026-12-29T05:25:04.024Z",
    "source": "staff",
    "reason": null,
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
  "canCloseOrder": false,
  "canPrint": true,
  "canUndispatch": false,
  "canValidate": false,
  "canRefresh": true
}
```

### The figures of the delivered parcel

```console
$ select the order, its payments, returns, stock movements and stock
order: Delivered, in Vendure Delivered
payments: Settled
returns: none
stock movements: order_dispatched shelf out 1
stock: 4 on the shelf, 0 damaged, 0 reserved
```

### It came back

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_SWAPPED>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_SWAPPED>",
  "to": "returned"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"60b-QQItvB8rkssgH3uwGZsYGQut22o"
date: Tue, 29 Dec 2026 05:25:04 GMT

{
  "id": "<ORDER_SWAPPED>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000008",
  "status": "Returned",
  "customerName": "Nadia Cherif",
  "phoneE164": "+213555010002",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 3000,
  "products": [
    {
      "label": "Synthetic blanket",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Ends courier",
    "system": "private-courier"
  },
  "trackingNumber": "#00000008",
  "trackingStatus": "returned",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2026-12-29T05:25:04.455Z",
  "dispatchedAt": "2026-12-29T05:23:52.218Z",
  "late": false,
  "hasCourierNotes": false,
  "payoutState": null,
  "carrierDeletedAt": null,
  "labelStatus": null,
  "address": "1 Rue Didouche Mourad",
  "buyerNote": null,
  "check": null,
  "history": [
    {
      "status": "delivered",
      "rawStatus": null,
      "occurredAt": "2026-12-29T05:25:04.024Z",
      "source": "staff",
      "seconds": null
    },
    {
      "status": "returned",
      "rawStatus": null,
      "occurredAt": "2026-12-29T05:25:04.455Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "end": {
    "id": "263537786173259777",
    "end": "returned",
    "stageBefore": "to-desk",
    "endedAt": "2026-12-29T05:25:04.455Z",
    "source": "staff",
    "reason": null,
    "isDisputed": false,
    "correction": "free",
    "correctableFrom": null,
    "mayBeLost": true,
    "countedSince": []
  },
  "corrections": [
    {
      "from": "delivered",
      "to": "returned",
      "source": "staff",
      "by": "Demo Owner",
      "note": null,
      "countedSince": [],
      "correctedAt": "2026-12-29T05:25:04.455Z"
    }
  ],
  "isEndRepeated": false,
  "canUpdateStatus": false,
  "canDeliver": false,
  "canReturn": false,
  "canMarkLost": false,
  "unheard": null,
  "canCloseOrder": false,
  "canPrint": true,
  "canUndispatch": false,
  "canValidate": false,
  "canRefresh": true
}
```

### The figures: nothing is paid, and a return waits for the goods

```console
$ select the order, its payments, returns, stock movements and stock
order: Returned, in Vendure Returned
payments: Cancelled, Cancelled
returns: undelivered open
stock movements: order_dispatched shelf out 1
stock: 4 on the shelf, 0 damaged, 0 reserved
```

