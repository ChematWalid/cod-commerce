# GET /orders/:id/parcel-doubts

The parcels of an order that its carrier never confirmed. Needs `orders.parcels.settle-doubt`; `GET /orders/:id/parcel` answers the same under `doubts` to who may dispatch.

### Nobody knows whether the carrier has it: two answers can be given

```http
GET http://127.0.0.1:23100/orders/<ORDER_UNSURE>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"14c-tQXbsNEtTp1SCvW9jdljq7NO2WQ"
date: Tue, 29 Dec 2026 12:33:54 GMT

[
  {
    "parcelId": "<PARCEL_UNSURE>",
    "state": "inDoubt",
    "agent": {
      "id": "<ACCOUNT_ENDS_CARRIER>",
      "name": "Elogistia Alger",
      "system": "elogistia"
    },
    "sentAt": "2026-12-29T12:32:58.389Z",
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
etag: W/"165-pMhjO+OAFz5SZWHGrlZjf9qvKtg"
date: Tue, 29 Dec 2026 12:33:54 GMT

[
  {
    "parcelId": "<PARCEL_FOUNDLATE>",
    "state": "notAdopted",
    "agent": {
      "id": "<ACCOUNT_ENDS_CARRIER>",
      "name": "Elogistia Alger",
      "system": "elogistia"
    },
    "sentAt": "2026-12-29T12:32:58.389Z",
    "foundNumber": "ELO-SYN-FOUND",
    "neverSentAt": "2026-12-29T12:33:00.841Z",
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
etag: W/"92-IIpGd4/JgxaCUc/k15wKk5WvG5w"
date: Tue, 29 Dec 2026 12:33:55 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T12:33:55.230Z",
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
etag: W/"2ac-Tp7EcE5WL4ph72+gn/fw/J8NfXU"
date: Tue, 29 Dec 2026 12:33:55 GMT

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
    "createdAt": "2026-12-29T12:32:58.389Z",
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
      "sentAt": "2026-12-29T12:32:58.389Z",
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
etag: W/"83-F7q1YSBOGU8f96YSzUiWvCMYl+A"
date: Tue, 29 Dec 2026 12:33:55 GMT

{
  "statusCode": 404,
  "code": "carriers.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ORDER_UNSURE>/parcel-doubts"
}
```

