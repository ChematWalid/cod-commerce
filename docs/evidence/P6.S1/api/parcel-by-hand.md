# POST /orders/:id/parcel-doubts/settle, dealt with by hand

A carrier has a parcel that no order can follow: its product was deleted while it had stock. The catalogue refuses that today, so this run deletes it in the database, as it could be before. Staff say whether the goods came back. Needs `orders.parcels.settle-doubt`.

### The only answer left

```http
GET http://127.0.0.1:23100/orders/<ORDER_BYHAND>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1a4-Ltb4UZYxM4iRaPuZich/CK/kyHY"
date: Sat, 02 Jan 2027 14:37:33 GMT

[
  {
    "parcelId": "<PARCEL_BYHAND>",
    "state": "notAdopted",
    "answers": [
      "handledByHand"
    ],
    "leadsTo": null,
    "blockedBy": "productDeleted",
    "agent": {
      "id": "265126196579139584",
      "name": "Elogistia Setif",
      "system": "elogistia"
    },
    "sentAt": "2027-01-02T14:36:51.317Z",
    "foundNumber": "ELO-SYN-FOUND",
    "neverSentAt": "2027-01-02T14:36:53.609Z",
    "isCarrierStillAsked": false,
    "needsTrackingNumber": false,
    "needsCarrierParcelId": false,
    "countedSince": []
  }
]
```

### Its delivery account can't be deleted yet: 409

```http
DELETE http://127.0.0.1:23100/delivery/carriers/265126196579139584
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"f7-GWfGqnn37Ae8Tg/aK0ySC+MCSfc"
date: Sat, 02 Jan 2027 14:37:33 GMT

{
  "statusCode": 409,
  "code": "carriers.account-has-parcels-in-doubt",
  "message": "1 parcel sent with this account waits for an answer. Answer on the page of its order, then delete the account.",
  "path": "/delivery/carriers/265126196579139584",
  "parcels": 1
}
```

### Without saying whether the goods came back: 422

```http
POST http://127.0.0.1:23100/orders/<ORDER_BYHAND>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_BYHAND>",
  "answer": "handledByHand"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"9a-5lEe2+loATRaUwce2UD4m5ejAfE"
date: Sat, 02 Jan 2027 14:37:33 GMT

{
  "statusCode": 422,
  "code": "carriers.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/<ORDER_BYHAND>/parcel-doubts/settle"
}
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/orders/<ORDER_BYHAND>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_BYHAND>",
  "answer": "handledByHand",
  "areGoodsBack": false,
  "note": "The company lost the box"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"99-iOc6RSFT7uOmk1zGsj/PZXwQ/vY"
date: Sat, 02 Jan 2027 14:37:34 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T14:37:34.724Z",
  "path": "/orders/<ORDER_BYHAND>/parcel-doubts/settle"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/orders/<ORDER_BYHAND>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_BYHAND>",
  "answer": "handledByHand",
  "areGoodsBack": false,
  "note": "The company lost the box"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"8a-0LeNGhTUoVWOWpVxnSYnI2T238U"
date: Sat, 02 Jan 2027 14:37:34 GMT

{
  "statusCode": 404,
  "code": "carriers.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ORDER_BYHAND>/parcel-doubts/settle"
}
```

### An order can still follow this one: 409

```http
POST http://127.0.0.1:23100/orders/<ORDER_APART>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_APART>",
  "answer": "handledByHand",
  "areGoodsBack": false
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"e6-gJ5w+40rylb30U4SiwkYL9KWLPg"
date: Sat, 02 Jan 2027 14:37:34 GMT

{
  "statusCode": 409,
  "code": "carriers.parcel-not-by-hand",
  "message": "An order can still follow this parcel, or another parcel of the order is being sent now. Reload the page.",
  "path": "/orders/<ORDER_APART>/parcel-doubts/settle"
}
```

### Nothing changed: its unit is on the shelf

```console
$ select the order and its product's stock
order: Cancelled
stock: 5 on the shelf, 0 reserved
```

### The goods did not come back

```http
POST http://127.0.0.1:23100/orders/<ORDER_BYHAND>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_BYHAND>",
  "answer": "handledByHand",
  "areGoodsBack": false,
  "note": "The company lost the box"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b-jyBV/yLnN06jioKs/XHfE+CeNPk"
date: Sat, 02 Jan 2027 14:37:35 GMT

{
  "shortItems": [],
  "ownOrder": null,
  "outcome": "handledByHand"
}
```

### Its unit left the shelf as a loss

```console
$ select the order and its product's stock
order: Cancelled
stock: 4 on the shelf, 0 reserved
```

### Said again: 409, with the answer given

```http
POST http://127.0.0.1:23100/orders/<ORDER_BYHAND>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_BYHAND>",
  "answer": "handledByHand",
  "areGoodsBack": false,
  "note": "The company lost the box"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"cf-wGyBjbcnpIBuED+s65KQRA6qCgM"
date: Sat, 02 Jan 2027 14:37:35 GMT

{
  "statusCode": 409,
  "code": "carriers.parcel-answered",
  "message": "This parcel was already dealt with by hand. Reload the page.",
  "path": "/orders/<ORDER_BYHAND>/parcel-doubts/settle",
  "answer": "handledByHand"
}
```

### Nothing waits any more

```http
GET http://127.0.0.1:23100/orders/<ORDER_BYHAND>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"
date: Sat, 02 Jan 2027 14:37:35 GMT

[]
```

### Its delivery account can be deleted now

```http
DELETE http://127.0.0.1:23100/delivery/carriers/265126196579139584
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 14:37:35 GMT
```

