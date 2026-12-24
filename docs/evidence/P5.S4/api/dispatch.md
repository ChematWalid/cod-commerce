# POST /orders/dispatch with a Yalidine account

One order, one parcel at the (synthetic) carrier.

### Dispatch: 202

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261701690309218304"
  ],
  "agentId": "<ACCOUNT_OK>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-cQBe0IE9DpL9Y9KkvxC1E2YSblw"

{
  "dispatchBatchId": "261701691307462656",
  "preflightFailures": []
}
```

### The worker has created the parcel at the carrier

```http
GET http://127.0.0.1:23100/orders/dispatch/261701691307462656
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13a-T3rV+xYO9yiPUlJWHmzNgZBy9zM"

{
  "dispatchBatchId": "261701691307462656",
  "dispatchedOrders": [
    "261701690309218304"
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

### The parcel, with the carrier's own number

```http
GET http://127.0.0.1:23100/orders/261701690309218304/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"152-X1oy7COsq64kV41Cd886Ci5mZGQ"

{
  "parcel": {
    "id": "261701691307462657",
    "state": "dispatched",
    "reason": null,
    "agent": {
      "id": "<ACCOUNT_OK>",
      "name": "Yalidine Alger",
      "system": "yalidine"
    },
    "trackingNumber": "yal-SYN0001",
    "trackingStatus": "to-desk",
    "openingAllowed": false,
    "createdAt": "2026-12-24T03:49:05.390Z",
    "dispatchedAt": "2026-12-24T03:49:05.534Z",
    "orderDisagrees": false
  }
}
```

