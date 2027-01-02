# POST /orders/tracking/:id/correct-end, returned to delivered

Staff said returned and processed the return; the buyer has the goods. Needs `orders.parcels.correct-end`, and `orders.returns.reverse` to undo the return.

### Marked returned

```http
POST http://127.0.0.1:23100/orders/return/<ORDER_UNDONE>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"563-I3+kuW5OLb9axVaG45CKVNKfCXM"
date: Sat, 02 Jan 2027 09:55:05 GMT

{
  "id": "<ORDER_UNDONE>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000009",
  "status": "Returned",
  "customerName": "Omar Brahimi",
  "phoneE164": "+213555010003",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 0,
  "orderTotal": 3000,
  "products": [
    {
      "label": "Synthetic mirror",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Ends courier",
    "system": "private-courier"
  },
  "trackingNumber": "#00000009",
  "trackingStatus": "returned",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2027-01-02T09:55:05.891Z",
  "dispatchedAt": "2027-01-02T09:53:52.932Z",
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
      "status": "returned",
      "rawStatus": null,
      "occurredAt": "2027-01-02T09:55:05.891Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "end": {
    "id": "<END_OF_UNDONE>",
    "end": "returned",
    "stageBefore": "to-desk",
    "endedAt": "2027-01-02T09:55:05.891Z",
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
  "canRecordAcceptance": true,
  "canCloseOrder": false,
  "canPrint": true,
  "canUndispatch": false,
  "canValidate": false,
  "canRefresh": true
}
```

### A return opened

```console
$ select the order, its payments, returns, stock movements and stock
order: Returned, in Vendure Returned
payments: Cancelled
returns: undelivered open
stock movements: order_dispatched shelf out 1
stock: 4 on the shelf, 0 damaged, 0 reserved
```

### The return is processed: 1 unit arrived

```http
POST http://127.0.0.1:23100/orders/returns/process/<RETURN_OF_UNDONE>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "products": [
    {
      "variantId": "108",
      "totalQuantity": 1,
      "damageQuantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"77-r78ggYx14gzXvQZnE8ta3WJzgsQ"
date: Sat, 02 Jan 2027 09:55:06 GMT

{
  "id": "<RETURN_OF_UNDONE>",
  "lines": [
    {
      "productId": "74",
      "variantId": "108",
      "restockQty": 1,
      "damagedQty": 0,
      "missingQty": 0
    }
  ]
}
```

### The unit is back on the shelf

```console
$ select the order, its payments, returns, stock movements and stock
order: Returned, in Vendure Returned
payments: Cancelled
returns: undelivered processed
stock movements: order_dispatched shelf out 1, return_restocked shelf in 1
stock: 5 on the shelf, 0 damaged, 0 reserved
```

### It was delivered: 409, the processed return is named

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_UNDONE>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_UNDONE>",
  "to": "delivered"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"17b-ZGFdvbyp9svM4cy6TCU4+i7Tbuo"
date: Sat, 02 Jan 2027 09:55:06 GMT

{
  "statusCode": 409,
  "code": "tracking.returns-contradicted",
  "message": "A return of these goods was already processed. Someone who can undo returns has to agree to undo it first.",
  "returns": [
    {
      "id": "<RETURN_OF_UNDONE>",
      "kind": "undelivered",
      "restock": 1,
      "damaged": 0,
      "missing": 0,
      "moves": [
        {
          "name": "Synthetic mirror",
          "move": "off-shelf",
          "quantity": 1
        }
      ],
      "countedSince": []
    }
  ],
  "mayReverse": true
}
```

### The owner agrees to undo that return

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_UNDONE>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_UNDONE>",
  "to": "delivered",
  "reverseReturnIds": [
    "<RETURN_OF_UNDONE>"
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"66d-6E11SIp0pzqw3S8iBiRss2iOw+4"
date: Sat, 02 Jan 2027 09:55:07 GMT

{
  "id": "<ORDER_UNDONE>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000009",
  "status": "Delivered",
  "customerName": "Omar Brahimi",
  "phoneE164": "+213555010003",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 3000,
  "orderTotal": 3000,
  "products": [
    {
      "label": "Synthetic mirror",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Ends courier",
    "system": "private-courier"
  },
  "trackingNumber": "#00000009",
  "trackingStatus": "delivered",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2027-01-02T09:55:06.872Z",
  "dispatchedAt": "2027-01-02T09:53:52.932Z",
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
      "status": "returned",
      "rawStatus": null,
      "occurredAt": "2027-01-02T09:55:05.891Z",
      "source": "staff",
      "seconds": null
    },
    {
      "status": "delivered",
      "rawStatus": null,
      "occurredAt": "2027-01-02T09:55:06.872Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "end": {
    "id": "265055295464542209",
    "end": "delivered",
    "stageBefore": "to-desk",
    "endedAt": "2027-01-02T09:55:06.872Z",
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
      "from": "returned",
      "to": "delivered",
      "source": "staff",
      "by": "Demo Owner",
      "note": null,
      "countedSince": [],
      "correctedAt": "2027-01-02T09:55:06.872Z"
    }
  ],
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

### The figures: the return is reversed, and its unit is off the shelf again

```console
$ select the order, its payments, returns, stock movements and stock
order: Delivered, in Vendure Delivered
payments: Cancelled, Settled
returns: undelivered reversed
stock movements: order_dispatched shelf out 1, return_restocked shelf in 1, return_reversed shelf out 1
stock: 4 on the shelf, 0 damaged, 0 reserved
```

### A second request that still names the old end: 409

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_UNDONE>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_UNDONE>",
  "to": "on_the_way"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"83-uKynEMC6uuMPs/g8MA0FspGXBuk"
date: Sat, 02 Jan 2027 09:55:07 GMT

{
  "statusCode": 409,
  "code": "tracking.end-changed",
  "message": "How this parcel ended has changed meanwhile. Reload it and look again."
}
```

