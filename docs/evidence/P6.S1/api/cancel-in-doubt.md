# POST /orders/cancel/:id, its parcel in doubt

`neverSentParcelIds` says that the parcels were never sent: they are settled and the order is cancelled together. Needs `orders.cancel` and `orders.parcels.settle-doubt`.

### A member who cancels, without the key to answer: 403

```http
POST http://127.0.0.1:23100/orders/cancel/<ORDER_CALLEDOFF>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "neverSentParcelIds": [
    "<PARCEL_CALLEDOFF>"
  ]
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"121-rcEZYeGBjUSkIos7mnfSy2GIqO4"
date: Fri, 01 Jan 2027 13:03:04 GMT

{
  "statusCode": 403,
  "code": "order-ops.parcel-answer-forbidden",
  "message": "The delivery company did not confirm whether it has this order's parcel. Someone who may answer for parcels has to say whether it was sent, then the order can be cancelled.",
  "path": "/orders/cancel/<ORDER_CALLEDOFF>"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/orders/cancel/<ORDER_CALLEDOFF>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "neverSentParcelIds": [
    "<PARCEL_CALLEDOFF>"
  ]
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7d-FCu70ugatEvTZhoCJyZxOCsBPww"
date: Fri, 01 Jan 2027 13:03:04 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/cancel/<ORDER_CALLEDOFF>"
}
```

### Nothing changed

```console
$ select the order and its product's stock
order: Confirmed
stock: 4 on the shelf, 0 reserved
```

### Never sent, and cancelled

```http
POST http://127.0.0.1:23100/orders/cancel/<ORDER_CALLEDOFF>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "neverSentParcelIds": [
    "<PARCEL_CALLEDOFF>"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"114-aA3dD5eiKkjnKCuiWMwC/CteINc"
date: Fri, 01 Jan 2027 13:03:05 GMT

{
  "id": "<ORDER_CALLEDOFF>",
  "orderNumber": "#00000021",
  "storeId": "<STORE_DEMO>",
  "status": "canceled",
  "customStatus": null,
  "statusSince": "2027-01-01T13:03:05.359Z",
  "scheduledAt": null,
  "confirmedAt": "2027-01-01T13:01:59.333Z",
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### Its unit is back on the shelf, reserved for nobody

```console
$ select the order and its product's stock
order: Cancelled
stock: 5 on the shelf, 0 reserved
```

