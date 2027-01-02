# POST /orders/:id/parcel-doubts/settle, dealt with by hand

A carrier has a parcel that no order can follow: its product was deleted. Staff say whether the goods came back. Needs `orders.parcels.settle-doubt`.

### The only answer left

```http
GET http://127.0.0.1:23100/orders/<ORDER_BYHAND>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1a4-31kSvLLyMJuNnK2dSSJ15IsYRTI"
date: Sat, 02 Jan 2027 10:06:43 GMT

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
      "id": "265058041748000768",
      "name": "Elogistia Setif",
      "system": "elogistia"
    },
    "sentAt": "2027-01-02T10:06:01.928Z",
    "foundNumber": "ELO-SYN-FOUND",
    "neverSentAt": "2027-01-02T10:06:04.231Z",
    "isCarrierStillAsked": false,
    "needsTrackingNumber": false,
    "needsCarrierParcelId": false,
    "countedSince": []
  }
]
```

### Its delivery account can't be deleted yet: 409

```http
DELETE http://127.0.0.1:23100/delivery/carriers/265058041748000768
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"f7-z9mHbJ9khwbi9i+jJl7yzy3ynuk"
date: Sat, 02 Jan 2027 10:06:43 GMT

{
  "statusCode": 409,
  "code": "carriers.account-has-parcels-in-doubt",
  "message": "1 parcel sent with this account waits for an answer. Answer on the page of its order, then delete the account.",
  "path": "/delivery/carriers/265058041748000768",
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
etag: W/"9a-lJSikLwi603TLqxTdPhJafbG/pU"
date: Sat, 02 Jan 2027 10:06:43 GMT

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
etag: W/"99-iDTi2TmV+QIahFx7ekvrWnmzoIM"
date: Sat, 02 Jan 2027 10:06:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T10:06:44.305Z",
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
etag: W/"8a-DzJQvnd1pUfbze2IwxU1OarYMR0"
date: Sat, 02 Jan 2027 10:06:44 GMT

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
etag: W/"e6-0la8sEkabNJiHq+hsyaTHfEr0Ys"
date: Sat, 02 Jan 2027 10:06:44 GMT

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
date: Sat, 02 Jan 2027 10:06:44 GMT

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
etag: W/"cf-nVwK58+7J3/l/Cjq5VChXZYSqrU"
date: Sat, 02 Jan 2027 10:06:44 GMT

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
date: Sat, 02 Jan 2027 10:06:45 GMT

[]
```

### Its delivery account can be deleted now

```http
DELETE http://127.0.0.1:23100/delivery/carriers/265058041748000768
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 10:06:45 GMT
```

