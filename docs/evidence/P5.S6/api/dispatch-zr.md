# POST /orders/dispatch with a ZR Express account

One order, one parcel at the (synthetic) carrier. The account validates by itself, so the parcel is ready to ship.

### Dispatch: 202

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261847231202594816"
  ],
  "agentId": "<ACCOUNT_ZR>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-lx08AxBZ1eVK1jJoENY1lXz48s8"

{
  "dispatchBatchId": "261847231793991680",
  "preflightFailures": []
}
```

### The worker has created the parcel at the carrier

```http
GET http://127.0.0.1:23100/orders/dispatch/261847231793991680
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13a-cTizR90T4Qa3sFAqdtGJwU4XwWY"

{
  "dispatchBatchId": "261847231793991680",
  "dispatchedOrders": [
    "261847231202594816"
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
GET http://127.0.0.1:23100/orders/261847231202594816/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"15a-PeCT40pLygdnOJ2l3UfXGR7ZdAU"

{
  "parcel": {
    "id": "261847231793991681",
    "state": "dispatched",
    "reason": null,
    "agent": {
      "id": "<ACCOUNT_ZR>",
      "name": "ZR Alger",
      "system": "zr-express"
    },
    "trackingNumber": "ZR-SYN0001",
    "trackingStatus": "to-desk",
    "openingAllowed": false,
    "createdAt": "2026-12-24T13:27:24.946Z",
    "dispatchedAt": "2026-12-24T13:27:25.097Z",
    "orderDisagrees": false,
    "check": null
  }
}
```

