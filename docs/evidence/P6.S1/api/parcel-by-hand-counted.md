# POST /orders/:id/parcel-doubts/settle, a product counted since

A product of the parcel was counted after its units were left out of the stock. Who says that the goods came back also says whether they were back at that count. `countedAt` names the count. Needs `orders.parcels.settle-doubt`.

### Counted without the unit that was away

```console
$ select the order and its product's stock
order: Cancelled
stock: 4 on the shelf, 0 reserved
```

### The parcel names the product and its last count

```http
GET http://127.0.0.1:23100/orders/<ORDER_SHELVED>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1fb-iLEhpeJkJxC0q9VEBe4HyDa6C34"
date: Sat, 02 Jan 2027 10:06:45 GMT

[
  {
    "parcelId": "<PARCEL_SHELVED>",
    "state": "notAdopted",
    "answers": [
      "handledByHand"
    ],
    "leadsTo": null,
    "blockedBy": "productDeleted",
    "agent": {
      "id": "265058025218248704",
      "name": "Elogistia Tlemcen",
      "system": "elogistia"
    },
    "sentAt": "2027-01-02T10:05:57.987Z",
    "foundNumber": "ELO-SYN-FOUND",
    "neverSentAt": "2027-01-02T10:06:00.284Z",
    "isCarrierStillAsked": false,
    "needsTrackingNumber": false,
    "needsCarrierParcelId": false,
    "countedSince": [
      {
        "variantId": "128",
        "name": "Synthetic bookend",
        "countedAt": "2027-01-02T10:06:00.591Z"
      }
    ]
  }
]
```

### Back, without that answer: 409 with the question

```http
POST http://127.0.0.1:23100/orders/<ORDER_SHELVED>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_SHELVED>",
  "answer": "handledByHand",
  "areGoodsBack": true
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"15d-VImLogM0Gp/k1MII3s5Asm50gY0"
date: Sat, 02 Jan 2027 10:06:45 GMT

{
  "statusCode": 409,
  "code": "carriers.parcel-counted-since",
  "message": "A product of this parcel was counted since. Say for each one whether it was already back at that count, then try again.",
  "path": "/orders/<ORDER_SHELVED>/parcel-doubts/settle",
  "countedSince": [
    {
      "variantId": "128",
      "name": "Synthetic bookend",
      "countedAt": "2027-01-02T10:06:00.591Z"
    }
  ]
}
```

### About an older count: 409 too

```http
POST http://127.0.0.1:23100/orders/<ORDER_SHELVED>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_SHELVED>",
  "answer": "handledByHand",
  "areGoodsBack": true,
  "wereBackAtCount": [
    {
      "variantId": "128",
      "countedAt": "2026-01-01T00:00:00.000Z",
      "wasBack": true
    }
  ]
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"15d-VImLogM0Gp/k1MII3s5Asm50gY0"
date: Sat, 02 Jan 2027 10:06:45 GMT

{
  "statusCode": 409,
  "code": "carriers.parcel-counted-since",
  "message": "A product of this parcel was counted since. Say for each one whether it was already back at that count, then try again.",
  "path": "/orders/<ORDER_SHELVED>/parcel-doubts/settle",
  "countedSince": [
    {
      "variantId": "128",
      "name": "Synthetic bookend",
      "countedAt": "2027-01-02T10:06:00.591Z"
    }
  ]
}
```

### Nothing was written

```console
$ select the order and its product's stock
order: Cancelled
stock: 4 on the shelf, 0 reserved
```

### It came back after the count

```http
POST http://127.0.0.1:23100/orders/<ORDER_SHELVED>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_SHELVED>",
  "answer": "handledByHand",
  "areGoodsBack": true,
  "wereBackAtCount": [
    {
      "variantId": "128",
      "countedAt": "2027-01-02T10:06:00.591Z",
      "wasBack": false
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b-jyBV/yLnN06jioKs/XHfE+CeNPk"
date: Sat, 02 Jan 2027 10:06:46 GMT

{
  "shortItems": [],
  "ownOrder": null,
  "outcome": "handledByHand"
}
```

### Its unit is on the shelf again

```console
$ select the order and its product's stock
order: Cancelled
stock: 5 on the shelf, 0 reserved
```

