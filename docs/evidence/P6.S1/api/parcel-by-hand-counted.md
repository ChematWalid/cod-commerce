# POST /orders/:id/parcel-doubts/settle, a product counted since

The product of the parcel was counted at 0, then deleted in the catalogue, after its units were left out of the stock. Who says that the goods came back also says whether they were back at that count. `countedAt` names the count. Needs `orders.parcels.settle-doubt`.

### Counted without the unit that was away

```console
$ select the order and its product's stock
order: Cancelled
stock: 0 on the shelf, 0 reserved
```

### The parcel names the product and its last count

```http
GET http://127.0.0.1:23100/orders/<ORDER_SHELVED>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1fb-v4xNVjiZod1zOpEtPW0mvL+uN/8"
date: Sat, 02 Jan 2027 14:37:35 GMT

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
      "id": "265126179940335616",
      "name": "Elogistia Tlemcen",
      "system": "elogistia"
    },
    "sentAt": "2027-01-02T14:36:47.364Z",
    "foundNumber": "ELO-SYN-FOUND",
    "neverSentAt": "2027-01-02T14:36:49.668Z",
    "isCarrierStillAsked": false,
    "needsTrackingNumber": false,
    "needsCarrierParcelId": false,
    "countedSince": [
      {
        "variantId": "129",
        "name": "Synthetic bookend",
        "countedAt": "2027-01-02T14:36:49.994Z"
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
etag: W/"15d-8VoFMlzvuiGn6FxSrpeIceCtqMo"
date: Sat, 02 Jan 2027 14:37:36 GMT

{
  "statusCode": 409,
  "code": "carriers.parcel-counted-since",
  "message": "A product of this parcel was counted since. Say for each one whether it was already back at that count, then try again.",
  "path": "/orders/<ORDER_SHELVED>/parcel-doubts/settle",
  "countedSince": [
    {
      "variantId": "129",
      "name": "Synthetic bookend",
      "countedAt": "2027-01-02T14:36:49.994Z"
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
      "variantId": "129",
      "countedAt": "2026-01-01T00:00:00.000Z",
      "wasBack": true
    }
  ]
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"15d-8VoFMlzvuiGn6FxSrpeIceCtqMo"
date: Sat, 02 Jan 2027 14:37:36 GMT

{
  "statusCode": 409,
  "code": "carriers.parcel-counted-since",
  "message": "A product of this parcel was counted since. Say for each one whether it was already back at that count, then try again.",
  "path": "/orders/<ORDER_SHELVED>/parcel-doubts/settle",
  "countedSince": [
    {
      "variantId": "129",
      "name": "Synthetic bookend",
      "countedAt": "2027-01-02T14:36:49.994Z"
    }
  ]
}
```

### Nothing was written

```console
$ select the order and its product's stock
order: Cancelled
stock: 0 on the shelf, 0 reserved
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
      "variantId": "129",
      "countedAt": "2027-01-02T14:36:49.994Z",
      "wasBack": false
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b-jyBV/yLnN06jioKs/XHfE+CeNPk"
date: Sat, 02 Jan 2027 14:37:36 GMT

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
stock: 1 on the shelf, 0 reserved
```

### It is in the stock list as a removed option, worth its buy price

```http
GET http://127.0.0.1:23100/inventory?q=Synthetic%20bookend
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1c7-zvIZtv+ihsQqe9EpQ6l0MKYy6gQ"
date: Sat, 02 Jan 2027 14:37:36 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "95",
      "title": "Synthetic bookend",
      "variants": [
        {
          "id": "265126176777830400",
          "variantId": "129",
          "onHand": 1,
          "allocated": 0,
          "sellable": 0,
          "damaged": 0,
          "lowQuantity": 2,
          "price": 900,
          "productId": "95",
          "name": "Synthetic bookend",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false,
          "isRemoved": true,
          "hasOtherOptions": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "95",
    "endCursor": "95",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

