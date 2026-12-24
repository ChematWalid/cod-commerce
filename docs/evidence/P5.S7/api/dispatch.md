# POST /orders/dispatch with an Elogistia account

One order, one parcel at the (synthetic) carrier. Its statuses come from the shared job `carrier-poll-tick`.

### Dispatch: 202

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261830531522498560"
  ],
  "agentId": "<ACCOUNT_OK>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-TlrAonADDn9qhmOCQOpZmILFA/c"

{
  "dispatchBatchId": "261830532952756224",
  "preflightFailures": []
}
```

### The worker has created the parcel at the carrier

```http
GET http://127.0.0.1:23100/orders/dispatch/261830532952756224
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13a-mlSIGrjfpzqMOteVVZnsRjGAynY"

{
  "dispatchBatchId": "261830532952756224",
  "dispatchedOrders": [
    "261830531522498560"
  ],
  "nonDispatchedOrders": [],
  "wrongPhone": [],
  "provinceUnavailable": [],
  "townUnavailable": [],
  "stockShort": [],
  "carrierAuthFailed": [],
  "carrierRateLimited": [],
  "senderBalanceRequired": [],
  "validationQueued": [],
  "failureReasons": [],
  "pending": []
}
```

### Polled: the parcel is delivered

```http
GET http://127.0.0.1:23100/orders/261830531522498560/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"156-VvEu35+ZucpCigChZ9ICzwyAQDI"

{
  "parcel": {
    "id": "261830532952756225",
    "state": "dispatched",
    "reason": null,
    "agent": {
      "id": "<ACCOUNT_OK>",
      "name": "Elogistia Alger",
      "system": "elogistia"
    },
    "trackingNumber": "ELO-SYN0001",
    "trackingStatus": "delivered",
    "openingAllowed": false,
    "createdAt": "2026-12-24T12:21:03.632Z",
    "dispatchedAt": "2026-12-24T12:21:03.804Z",
    "orderDisagrees": false
  }
}
```

