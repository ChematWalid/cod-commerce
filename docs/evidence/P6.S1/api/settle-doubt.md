# POST /orders/:id/parcel-doubts/settle

A member says what became of the parcel. Needs `orders.parcels.settle-doubt`.

### A member without the key: 403

```http
POST http://127.0.0.1:23100/orders/<ORDER_UNSURE>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_UNSURE>",
  "answer": "neverSent"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"99-27aI0KfwlJA7sRhyniY5BKALy1k"
date: Sat, 02 Jan 2027 10:05:50 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T10:05:50.560Z",
  "path": "/orders/<ORDER_UNSURE>/parcel-doubts/settle"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/orders/<ORDER_UNSURE>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_UNSURE>",
  "answer": "neverSent"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"8a-IGMf7+n4tHQPDgBAPT36j4ESLtc"
date: Sat, 02 Jan 2027 10:05:50 GMT

{
  "statusCode": 404,
  "code": "carriers.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ORDER_UNSURE>/parcel-doubts/settle"
}
```

### It was never sent

```http
POST http://127.0.0.1:23100/orders/<ORDER_UNSURE>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_UNSURE>",
  "answer": "neverSent"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"37-26Y1ysDRPxk2jjjXVnB10cV8lJ4"
date: Sat, 02 Jan 2027 10:05:51 GMT

{
  "shortItems": [],
  "ownOrder": null,
  "outcome": "neverSent"
}
```

### Its unit is back, reserved for the order

```console
$ select the order and its product's stock
order: Confirmed
stock: 5 on the shelf, 1 reserved
```

### Said again: 409, with the answer given

```http
POST http://127.0.0.1:23100/orders/<ORDER_UNSURE>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_UNSURE>",
  "answer": "neverSent"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"d8-tHhfLNfNAver/ax7juYUr4WuI7M"
date: Sat, 02 Jan 2027 10:05:51 GMT

{
  "statusCode": 409,
  "code": "carriers.parcel-answered",
  "message": "It was already answered that this parcel was never sent. Reload the page.",
  "path": "/orders/<ORDER_UNSURE>/parcel-doubts/settle",
  "answer": "neverSent"
}
```

### The carrier has it, without its number: 422

```http
POST http://127.0.0.1:23100/orders/<ORDER_TAKEN>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_TAKEN>",
  "answer": "carrierHasIt"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"a6-207d+1U6FwNrSl2s1/5pytDimSU"
date: Sat, 02 Jan 2027 10:05:51 GMT

{
  "statusCode": 422,
  "code": "carriers.tracking-number-required",
  "message": "Enter the parcel's tracking number.",
  "path": "/orders/<ORDER_TAKEN>/parcel-doubts/settle"
}
```

### The carrier has it: the order is shipped

```http
POST http://127.0.0.1:23100/orders/<ORDER_TAKEN>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_TAKEN>",
  "answer": "carrierHasIt",
  "trackingNumber": "ELO-SYN-TYPED"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"35-YlziXDtq6m9yIUSHj+XrScKhVlM"
date: Sat, 02 Jan 2027 10:05:52 GMT

{
  "shortItems": [],
  "ownOrder": null,
  "outcome": "shipped"
}
```

### Its unit left the shelf once

```console
$ select the order and its product's stock
order: Shipped
stock: 4 on the shelf, 0 reserved
```

### Found after "never sent": the order follows it

```http
POST http://127.0.0.1:23100/orders/<ORDER_FOUNDLATE>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_FOUNDLATE>",
  "answer": "carrierHasIt"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"35-YlziXDtq6m9yIUSHj+XrScKhVlM"
date: Sat, 02 Jan 2027 10:05:52 GMT

{
  "shortItems": [],
  "ownOrder": null,
  "outcome": "shipped"
}
```

