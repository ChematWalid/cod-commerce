# GET /orders/:id/parcel

The order's newest parcel, or null. A Private Courier's tracking number is the order number.

### A dispatched order

```http
GET http://127.0.0.1:23100/orders/<ID_3760>/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"140-XyrCCr+GFk4vLvelxnozwDJptYs"

{
  "parcel": {
    "id": "<ID_0865>",
    "state": "dispatched",
    "reason": null,
    "agent": {
      "id": "<ACCOUNT_CENTRE>",
      "name": "Centre courier",
      "system": "private-courier"
    },
    "trackingNumber": "#00000103",
    "trackingStatus": "to-desk",
    "openingAllowed": false,
    "createdAt": "2026-12-22T06:48:49.667Z",
    "dispatchedAt": "2026-12-22T06:48:49.873Z"
  }
}
```

### An order never dispatched

```http
GET http://127.0.0.1:23100/orders/261022122921431040/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"f-2JOvaT9Zw0GOcBKXFISH9C1PytQ"

{
  "parcel": null
}
```

### The other business's owner: 404

```http
GET http://127.0.0.1:23100/orders/<ID_3760>/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7c-jTRN0d8DZsRzXCWGWaZaMz7tRdc"

{
  "statusCode": 404,
  "code": "carriers.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ID_3760>/parcel"
}
```

