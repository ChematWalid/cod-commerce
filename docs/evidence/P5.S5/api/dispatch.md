# POST /orders/dispatch with an Ecotrack account

Four orders, four parcels at the (synthetic) carrier, waiting to be validated.

### Dispatch: 202

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261911315855970304",
    "261911317772767232",
    "261911319622455296",
    "261911321388257280"
  ],
  "agentId": "<ACCOUNT_OK>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-/Pj/nM/aa2ldaj81yQ0w8DB8Nd4"

{
  "dispatchBatchId": "261911322193563648",
  "preflightFailures": []
}
```

### The worker has created the parcels at the carrier

```http
GET http://127.0.0.1:23100/orders/dispatch/261911322193563648
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1cc-XTR03LiCiNQGUEUfmVC7RIaPJdQ"

{
  "dispatchBatchId": "261911322193563648",
  "dispatchedOrders": [
    "261911315855970304",
    "261911317772767232",
    "261911319622455296",
    "261911321388257280"
  ],
  "nonDispatchedOrders": [],
  "wrongPhone": [],
  "provinceUnavailable": [],
  "townUnavailable": [],
  "stockShort": [],
  "carrierAuthFailed": [],
  "carrierRateLimited": [],
  "senderBalanceRequired": [],
  "validationQueued": [
    "261911315855970304",
    "261911317772767232",
    "261911319622455296",
    "261911321388257280"
  ],
  "failureReasons": [],
  "pending": []
}
```

### The parcel, with the carrier's own number

```http
GET http://127.0.0.1:23100/orders/261911315855970304/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"161-yxhvt4/3AW7hET82hRrrvhUKjiU"

{
  "parcel": {
    "id": "261911322193563649",
    "state": "dispatched",
    "reason": null,
    "agent": {
      "id": "<ACCOUNT_OK>",
      "name": "DHD Alger",
      "system": "dhd"
    },
    "trackingNumber": "ECO-SYN0001",
    "trackingStatus": "awaiting-validation",
    "openingAllowed": false,
    "createdAt": "2026-12-24T17:42:05.288Z",
    "dispatchedAt": "2026-12-24T17:42:13.268Z",
    "orderDisagrees": false,
    "check": null
  }
}
```

