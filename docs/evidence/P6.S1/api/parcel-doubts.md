# GET /orders/:id/parcel-doubts

The parcels of an order that its carrier never confirmed. Needs `orders.parcels.settle-doubt`; `GET /orders/:id/parcel` answers the same under `doubts` to who may dispatch.

### Nobody knows whether the carrier has it: two answers can be given

```http
GET http://127.0.0.1:23100/orders/<ORDER_UNSURE>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"14c-gEDRAbVBNki0RBHC6gEeIJhmE1w"
date: Tue, 29 Dec 2026 05:33:57 GMT

[
  {
    "parcelId": "<PARCEL_UNSURE>",
    "state": "inDoubt",
    "agent": {
      "id": "<ACCOUNT_ENDS_CARRIER>",
      "name": "Elogistia Alger",
      "system": "elogistia"
    },
    "sentAt": "2026-12-29T05:33:02.137Z",
    "foundNumber": null,
    "neverSentAt": null,
    "isCarrierStillAsked": false,
    "answers": [
      "neverSent",
      "carrierHasIt"
    ],
    "needsTrackingNumber": true,
    "needsCarrierParcelId": false
  }
]
```

### Found after "never sent": the order can still follow it

```http
GET http://127.0.0.1:23100/orders/<ORDER_FOUNDLATE>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"165-BwXMPS0L/GjPVNXGbMU5CxCl9SY"
date: Tue, 29 Dec 2026 05:33:57 GMT

[
  {
    "parcelId": "<PARCEL_FOUNDLATE>",
    "state": "notAdopted",
    "agent": {
      "id": "<ACCOUNT_ENDS_CARRIER>",
      "name": "Elogistia Alger",
      "system": "elogistia"
    },
    "sentAt": "2026-12-29T05:33:02.137Z",
    "foundNumber": "ELO-SYN-FOUND",
    "neverSentAt": "2026-12-29T05:33:04.541Z",
    "isCarrierStillAsked": false,
    "answers": [
      "carrierHasIt"
    ],
    "needsTrackingNumber": false,
    "needsCarrierParcelId": false
  }
]
```

### A member who dispatches, without the key: 403

```http
GET http://127.0.0.1:23100/orders/<ORDER_UNSURE>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"92-esEL5vdhYBDqCvw7o9EEoTn/nWg"
date: Tue, 29 Dec 2026 05:33:58 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T05:33:58.372Z",
  "path": "/orders/<ORDER_UNSURE>/parcel-doubts"
}
```

### The same member reads the parcel, with its doubt

```http
GET http://127.0.0.1:23100/orders/<ORDER_UNSURE>/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"29c-+6OQiAI2zFpAUuyBoUSMb6ROK20"
date: Tue, 29 Dec 2026 05:33:58 GMT

{
  "parcel": {
    "id": "<PARCEL_UNSURE>",
    "state": "failed",
    "reason": "carrierNoAnswer",
    "agent": {
      "id": "<ACCOUNT_ENDS_CARRIER>",
      "name": "Elogistia Alger",
      "system": "elogistia"
    },
    "trackingNumber": null,
    "trackingStatus": null,
    "openingAllowed": false,
    "createdAt": "2026-12-29T05:33:02.137Z",
    "dispatchedAt": null,
    "orderDisagrees": false,
    "check": null
  },
  "doubts": [
    {
      "parcelId": "<PARCEL_UNSURE>",
      "state": "inDoubt",
      "agent": {
        "id": "<ACCOUNT_ENDS_CARRIER>",
        "name": "Elogistia Alger",
        "system": "elogistia"
      },
      "sentAt": "2026-12-29T05:33:02.137Z",
      "foundNumber": null,
      "neverSentAt": null,
      "isCarrierStillAsked": false,
      "answers": [
        "neverSent",
        "carrierHasIt"
      ],
      "needsTrackingNumber": true,
      "needsCarrierParcelId": false
    }
  ]
}
```

### Another business: 404

```http
GET http://127.0.0.1:23100/orders/<ORDER_UNSURE>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"83-8hBNOxZz9mV/YtfCiEJMEY2myHg"
date: Tue, 29 Dec 2026 05:33:58 GMT

{
  "statusCode": 404,
  "code": "carriers.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ORDER_UNSURE>/parcel-doubts"
}
```

