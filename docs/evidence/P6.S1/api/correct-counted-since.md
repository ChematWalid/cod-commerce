# POST /orders/tracking/:id/correct-end, stock counted since

The shelf was counted after the return was processed, so the count stands and the correction leaves it alone.

### Marked returned

```http
POST http://127.0.0.1:23100/orders/return/<ORDER_COUNTED>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"50d-r+Tf7j83x9ZXvdyRpnduUrcWCz0"
date: Tue, 29 Dec 2026 05:25:06 GMT

{
  "id": "<ORDER_COUNTED>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000010",
  "status": "Returned",
  "customerName": "Yacine Haddad",
  "phoneE164": "+213555010004",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 3000,
  "products": [
    {
      "label": "Synthetic basket",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Ends courier",
    "system": "private-courier"
  },
  "trackingNumber": "#00000010",
  "trackingStatus": "returned",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2026-12-29T05:25:06.433Z",
  "dispatchedAt": "2026-12-29T05:23:52.128Z",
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
      "status": "returned",
      "rawStatus": null,
      "occurredAt": "2026-12-29T05:25:06.433Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "end": {
    "id": "<END_OF_COUNTED>",
    "end": "returned",
    "stageBefore": "to-desk",
    "endedAt": "2026-12-29T05:25:06.433Z",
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
POST http://127.0.0.1:23100/orders/returns/process/<RETURN_OF_COUNTED>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "products": [
    {
      "variantId": "109",
      "totalQuantity": 1,
      "damageQuantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"77-3V2zOtIiqzYvzvpZ+zBxxiTwotQ"
date: Tue, 29 Dec 2026 05:25:07 GMT

{
  "id": "<RETURN_OF_COUNTED>",
  "lines": [
    {
      "productId": "75",
      "variantId": "109",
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

### The shelf is counted: 4 units, not 5

```http
POST http://127.0.0.1:23100/inventory/adjust/263537470182785024
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a84e94cd-dce7-4d4e-a4c2-e013701b4e02

{
  "delta": -1,
  "reason": "stock_count"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7b-Areg1IJJ9hEhD9w52IS+L6gSTjg"
date: Tue, 29 Dec 2026 05:25:07 GMT

{
  "id": "263537470182785024",
  "variantId": "109",
  "onHand": 4,
  "allocated": 0,
  "sellable": 4,
  "damaged": 0,
  "lowQuantity": 2,
  "price": 900
}
```

### It was delivered: 409, with what was counted since

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_COUNTED>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_COUNTED>",
  "to": "delivered"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"16c-u2tAOqtEQavm/2uCnr7PDK+9gWM"
date: Tue, 29 Dec 2026 05:25:07 GMT

{
  "statusCode": 409,
  "code": "tracking.returns-contradicted",
  "message": "A return of these goods was already processed. Someone who can undo returns has to agree to undo it first.",
  "returns": [
    {
      "id": "<RETURN_OF_COUNTED>",
      "kind": "undelivered",
      "restock": 1,
      "damaged": 0,
      "missing": 0,
      "moves": [],
      "countedSince": [
        {
          "name": "Synthetic basket",
          "bucket": "shelf"
        }
      ]
    }
  ],
  "mayReverse": true
}
```

### The owner agrees to undo that return

```http
POST http://127.0.0.1:23100/orders/tracking/<ORDER_COUNTED>/correct-end
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "endId": "<END_OF_COUNTED>",
  "to": "delivered",
  "reverseReturnIds": [
    "<RETURN_OF_COUNTED>"
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"640-U4fpqadQdzcZNIIArbCavy6jn08"
date: Tue, 29 Dec 2026 05:25:07 GMT

{
  "id": "<ORDER_COUNTED>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000010",
  "status": "Delivered",
  "customerName": "Yacine Haddad",
  "phoneE164": "+213555010004",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 3000,
  "products": [
    {
      "label": "Synthetic basket",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Ends courier",
    "system": "private-courier"
  },
  "trackingNumber": "#00000010",
  "trackingStatus": "delivered",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2026-12-29T05:25:07.516Z",
  "dispatchedAt": "2026-12-29T05:23:52.128Z",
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
      "status": "returned",
      "rawStatus": null,
      "occurredAt": "2026-12-29T05:25:06.433Z",
      "source": "staff",
      "seconds": null
    },
    {
      "status": "delivered",
      "rawStatus": null,
      "occurredAt": "2026-12-29T05:25:07.516Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "end": {
    "id": "263537798999441408",
    "end": "delivered",
    "stageBefore": "to-desk",
    "endedAt": "2026-12-29T05:25:07.516Z",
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
      "countedSince": [
        {
          "name": "Synthetic basket",
          "bucket": "shelf"
        }
      ],
      "correctedAt": "2026-12-29T05:25:07.516Z"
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

### The figures: the return is reversed, and the shelf stays as counted

```console
$ select the order, its payments, returns, stock movements and stock
order: Delivered, in Vendure Delivered
payments: Cancelled, Settled
returns: undelivered reversed
stock movements: order_dispatched shelf out 1, return_restocked shelf in 1, return_reversed shelf none 0
stock: 4 on the shelf, 0 damaged, 0 reserved
```

### The parcel says what was left as counted

```http
GET http://127.0.0.1:23100/orders/tracking/<ORDER_COUNTED>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"640-U4fpqadQdzcZNIIArbCavy6jn08"
date: Tue, 29 Dec 2026 05:25:08 GMT

{
  "id": "<ORDER_COUNTED>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000010",
  "status": "Delivered",
  "customerName": "Yacine Haddad",
  "phoneE164": "+213555010004",
  "wilayaCode": "16",
  "communeOns": 1601,
  "deliveryType": "home",
  "total": 3000,
  "products": [
    {
      "label": "Synthetic basket",
      "quantity": 1
    }
  ],
  "carrier": {
    "name": "Ends courier",
    "system": "private-courier"
  },
  "trackingNumber": "#00000010",
  "trackingStatus": "delivered",
  "rawTrackingStatus": null,
  "trackingStatusSince": "2026-12-29T05:25:07.516Z",
  "dispatchedAt": "2026-12-29T05:23:52.128Z",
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
      "status": "returned",
      "rawStatus": null,
      "occurredAt": "2026-12-29T05:25:06.433Z",
      "source": "staff",
      "seconds": null
    },
    {
      "status": "delivered",
      "rawStatus": null,
      "occurredAt": "2026-12-29T05:25:07.516Z",
      "source": "staff",
      "seconds": null
    }
  ],
  "notes": [],
  "end": {
    "id": "263537798999441408",
    "end": "delivered",
    "stageBefore": "to-desk",
    "endedAt": "2026-12-29T05:25:07.516Z",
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
      "countedSince": [
        {
          "name": "Synthetic basket",
          "bucket": "shelf"
        }
      ],
      "correctedAt": "2026-12-29T05:25:07.516Z"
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

