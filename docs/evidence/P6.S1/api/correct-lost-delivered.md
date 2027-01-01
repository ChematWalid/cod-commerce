# POST /orders/tracking/:id/correct-end, lost to delivered

The parcel marked lost was delivered. Needs `orders.parcels.correct-end`.

### Marked lost

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_FOUND>/lost
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "reason": "The van was robbed",
  "lostAt": "2027-01-01"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"50b-jRdQjqZIlj5yJOnFwRBvFE1kYuU"
date: Fri, 01 Jan 2027 12:55:02 GMT

{
  "id": "<ORDER_FOUND>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000007",
  "status": "Returned",
  "customerName": "Samia Kaci",
  "phoneE164": "+213555010001",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 0,
  "products": [
    {
      "label": "Synthetic kettle",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Ends courier",
    "system": "private-courier"
  },
  "trackingNumber": "#00000007",
  "trackingStatus": "lost",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2027-01-01T12:55:02.310Z",
  "dispatchedAt": "2027-01-01T12:53:22.786Z",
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
      "status": "lost",
      "rawStatus": null,
      "occurredAt": "2027-01-01T12:55:02.310Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "end": {
    "id": "<END_OF_FOUND>",
    "end": "lost",
    "stageBefore": "to-desk",
    "endedAt": "2027-01-01T12:55:02.310Z",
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
  "canCloseOrder": false,
  "canPrint": true,
  "canUndispatch": false,
  "canValidate": false,
  "canRefresh": true
}
```

### The figures of the lost parcel

```console
$ select the order, its payments, returns, stock movements and stock
order: Returned, in Vendure Returned, lost
payments: Cancelled
returns: none
stock movements: order_dispatched shelf out 1, parcel_lost carrier out 1
stock: 4 on the shelf, 0 damaged, 0 reserved
```

### It was delivered

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_FOUND>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_FOUND>",
  "to": "delivered"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"609-GGu1sPhq9bv3rvqhbgXpCrKuEdM"
date: Fri, 01 Jan 2027 12:55:02 GMT

{
  "id": "<ORDER_FOUND>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000007",
  "status": "Delivered",
  "customerName": "Samia Kaci",
  "phoneE164": "+213555010001",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 3000,
  "products": [
    {
      "label": "Synthetic kettle",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Ends courier",
    "system": "private-courier"
  },
  "trackingNumber": "#00000007",
  "trackingStatus": "delivered",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2027-01-01T12:55:02.631Z",
  "dispatchedAt": "2027-01-01T12:53:22.786Z",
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
      "status": "lost",
      "rawStatus": null,
      "occurredAt": "2027-01-01T12:55:02.310Z",
      "source": "staff",
      "seconds": null
    },
    {
      "status": "delivered",
      "rawStatus": null,
      "occurredAt": "2027-01-01T12:55:02.631Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "end": {
    "id": "264738188457676800",
    "end": "delivered",
    "stageBefore": "to-desk",
    "endedAt": "2027-01-01T12:55:02.631Z",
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
      "from": "lost",
      "to": "delivered",
      "source": "staff",
      "by": "Demo Owner",
      "note": null,
      "countedSince": [],
      "correctedAt": "2027-01-01T12:55:02.631Z"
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

### The figures: paid by a new payment, and the loss is taken back

```console
$ select the order, its payments, returns, stock movements and stock
order: Delivered, in Vendure Delivered
payments: Cancelled, Settled
returns: none
stock movements: order_dispatched shelf out 1, parcel_lost carrier out 1, parcel_lost_reversed carrier in 1
stock: 4 on the shelf, 0 damaged, 0 reserved
```

