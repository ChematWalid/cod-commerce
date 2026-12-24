# POST /orders/dispatch with an Ecotrack account

Three orders, three parcels at the (synthetic) carrier, waiting to be validated.

### Dispatch: 202

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261856710652596224",
    "261856713039155200",
    "261856715320856576"
  ],
  "agentId": "<ACCOUNT_OK>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-6uUCeSNdmrVebejk6MoeAAmA8+I"

{
  "dispatchBatchId": "261856716231020544",
  "preflightFailures": []
}
```

### The worker has created the parcels at the carrier

```http
GET http://127.0.0.1:23100/orders/dispatch/261856716231020544
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1a2-LAXeSsEIYErCZg+RMW+l+czFiYI"

{
  "dispatchBatchId": "261856716231020544",
  "dispatchedOrders": [
    "261856710652596224",
    "261856713039155200",
    "261856715320856576"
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
    "261856710652596224",
    "261856713039155200",
    "261856715320856576"
  ],
  "failureReasons": [],
  "pending": []
}
```

### The parcel, with the carrier's own number

```http
GET http://127.0.0.1:23100/orders/261856710652596224/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"161-MYAh94jt9mkGMl6mvZwcQTFb53A"

{
  "parcel": {
    "id": "261856716231020545",
    "state": "dispatched",
    "reason": null,
    "agent": {
      "id": "<ACCOUNT_OK>",
      "name": "DHD Alger",
      "system": "dhd"
    },
    "trackingNumber": "ECO-SYN0003",
    "trackingStatus": "awaiting-validation",
    "openingAllowed": false,
    "createdAt": "2026-12-24T14:05:06.213Z",
    "dispatchedAt": "2026-12-24T14:05:13.477Z",
    "orderDisagrees": false,
    "check": null
  }
}
```

