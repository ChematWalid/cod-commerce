# GET /orders/:id/parcel-doubts

The parcels of an order that its carrier never confirmed. Needs `orders.parcels.settle-doubt`; `GET /orders/:id/parcel` answers the same under `doubts` to who may dispatch.

### Nobody knows whether the carrier has it: two answers can be given

```http
GET http://127.0.0.1:23100/orders/<ORDER_UNSURE>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"185-y6YKCeOlwWZVMVscMXVN8iQuu0M"
date: Sat, 02 Jan 2027 10:04:43 GMT

[
  {
    "parcelId": "<PARCEL_UNSURE>",
    "state": "inDoubt",
    "answers": [
      "neverSent",
      "carrierHasIt"
    ],
    "leadsTo": "thisOrder",
    "blockedBy": null,
    "agent": {
      "id": "<ACCOUNT_ENDS_CARRIER>",
      "name": "Elogistia Alger",
      "system": "elogistia"
    },
    "sentAt": "2027-01-02T10:03:03.660Z",
    "foundNumber": null,
    "neverSentAt": null,
    "isCarrierStillAsked": false,
    "needsTrackingNumber": true,
    "needsCarrierParcelId": false,
    "countedSince": []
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
etag: W/"19e-2jO5OM1jyetaROn8iV/QPKztegE"
date: Sat, 02 Jan 2027 10:04:43 GMT

[
  {
    "parcelId": "<PARCEL_FOUNDLATE>",
    "state": "notAdopted",
    "answers": [
      "carrierHasIt"
    ],
    "leadsTo": "thisOrder",
    "blockedBy": null,
    "agent": {
      "id": "<ACCOUNT_ENDS_CARRIER>",
      "name": "Elogistia Alger",
      "system": "elogistia"
    },
    "sentAt": "2027-01-02T10:03:03.660Z",
    "foundNumber": "ELO-SYN-FOUND",
    "neverSentAt": "2027-01-02T10:03:06.275Z",
    "isCarrierStillAsked": false,
    "needsTrackingNumber": false,
    "needsCarrierParcelId": false,
    "countedSince": []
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
etag: W/"92-DsWVfRdjs5BUndqaeUJ/Pz+X8ho"
date: Sat, 02 Jan 2027 10:04:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T10:04:44.743Z",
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
etag: W/"2f9-iMbTfUQvbxYIlNxY2qy1FZ+fURY"
date: Sat, 02 Jan 2027 10:04:44 GMT

{
  "parcel": {
    "id": "<PARCEL_UNSURE>",
    "state": "failed",
    "reason": "carrierNoAnswer",
    "hasOwnOrder": false,
    "agent": {
      "id": "<ACCOUNT_ENDS_CARRIER>",
      "name": "Elogistia Alger",
      "system": "elogistia"
    },
    "trackingNumber": null,
    "trackingStatus": null,
    "openingAllowed": false,
    "createdAt": "2027-01-02T10:03:03.660Z",
    "dispatchedAt": null,
    "orderDisagrees": false,
    "check": null,
    "rerouted": null
  },
  "doubts": [
    {
      "parcelId": "<PARCEL_UNSURE>",
      "state": "inDoubt",
      "answers": [
        "neverSent",
        "carrierHasIt"
      ],
      "leadsTo": "thisOrder",
      "blockedBy": null,
      "agent": {
        "id": "<ACCOUNT_ENDS_CARRIER>",
        "name": "Elogistia Alger",
        "system": "elogistia"
      },
      "sentAt": "2027-01-02T10:03:03.660Z",
      "foundNumber": null,
      "neverSentAt": null,
      "isCarrierStillAsked": false,
      "needsTrackingNumber": true,
      "needsCarrierParcelId": false,
      "countedSince": []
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
etag: W/"83-OIfIv3cXNOouOy5oTkBLIQwS69U"
date: Sat, 02 Jan 2027 10:04:44 GMT

{
  "statusCode": 404,
  "code": "carriers.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ORDER_UNSURE>/parcel-doubts"
}
```

