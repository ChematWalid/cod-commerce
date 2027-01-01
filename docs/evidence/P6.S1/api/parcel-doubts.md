# GET /orders/:id/parcel-doubts

The parcels of an order that its carrier never confirmed. Needs `orders.parcels.settle-doubt`; `GET /orders/:id/parcel` answers the same under `doubts` to who may dispatch.

### Nobody knows whether the carrier has it: two answers can be given

```http
GET http://127.0.0.1:23100/orders/<ORDER_UNSURE>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"14c-9e+9qd6eu/647tr69xpkTQe8UUA"
date: Fri, 01 Jan 2027 13:03:02 GMT

[
  {
    "parcelId": "<PARCEL_UNSURE>",
    "state": "inDoubt",
    "agent": {
      "id": "<ACCOUNT_ENDS_CARRIER>",
      "name": "Elogistia Alger",
      "system": "elogistia"
    },
    "sentAt": "2027-01-01T13:01:59.996Z",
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
etag: W/"165-uQWdyGJzBiqokHsdfX5/JcGBDys"
date: Fri, 01 Jan 2027 13:03:02 GMT

[
  {
    "parcelId": "<PARCEL_FOUNDLATE>",
    "state": "notAdopted",
    "agent": {
      "id": "<ACCOUNT_ENDS_CARRIER>",
      "name": "Elogistia Alger",
      "system": "elogistia"
    },
    "sentAt": "2027-01-01T13:01:59.996Z",
    "foundNumber": "ELO-SYN-FOUND",
    "neverSentAt": "2027-01-01T13:02:02.301Z",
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
etag: W/"92-SlhkRuSOM8ji/1XB2N0my4Rp2sI"
date: Fri, 01 Jan 2027 13:03:02 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T13:03:02.680Z",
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
etag: W/"2ac-PP+e8zpqnv58ACRLvr/kZfFS4EQ"
date: Fri, 01 Jan 2027 13:03:02 GMT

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
    "createdAt": "2027-01-01T13:01:59.996Z",
    "dispatchedAt": null,
    "orderDisagrees": false,
    "check": null,
    "rerouted": null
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
      "sentAt": "2027-01-01T13:01:59.996Z",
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
etag: W/"83-I4IoY3NQ2WJvxiJMlqpWRYsfoEA"
date: Fri, 01 Jan 2027 13:03:02 GMT

{
  "statusCode": 404,
  "code": "carriers.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ORDER_UNSURE>/parcel-doubts"
}
```

