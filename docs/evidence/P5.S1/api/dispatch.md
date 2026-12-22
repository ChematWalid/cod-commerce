# POST /orders/dispatch

Writes a parcel for each order that can go and answers with the batch; refused orders come back with their reason. Without `agentId` each order goes with its own carrier.

### A mixed batch: one order goes, six are refused

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "<ID_3760>",
    "261022122921431040",
    "261022126209765376",
    "261022130852859904",
    "261022135512731648",
    "261022140092911616",
    "9007199254740881"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"1f9-7Jzr6Snih0tOYiz5P0SXF6ANePs"

{
  "dispatchBatchId": "261022148112420864",
  "preflightFailures": [
    {
      "codOrderId": "9007199254740881",
      "reason": "notFound",
      "detail": null
    },
    {
      "codOrderId": "261022122921431040",
      "reason": "notConfirmed",
      "detail": null
    },
    {
      "codOrderId": "261022126209765376",
      "reason": "wrongPhone",
      "detail": null
    },
    {
      "codOrderId": "261022130852859904",
      "reason": "provinceUnavailable",
      "detail": null
    },
    {
      "codOrderId": "261022135512731648",
      "reason": "townUnavailable",
      "detail": null
    },
    {
      "codOrderId": "261022140092911616",
      "reason": "noCarrier",
      "detail": null
    }
  ]
}
```

### The dispatched order sent again: accepted, nothing new

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "<ID_3760>"
  ],
  "agentId": "<ACCOUNT_CENTRE>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-5CHFugTxVyiAr3rST8FzpsRfjQM"

{
  "dispatchBatchId": "261022158795313152",
  "preflightFailures": []
}
```

### The second batch lists the same order as dispatched

```http
GET http://127.0.0.1:23100/orders/dispatch/261022158795313152
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13a-epkckgpCDCC5L0YjbUQSU3M5fug"

{
  "dispatchBatchId": "261022158795313152",
  "dispatchedOrders": [
    "<ID_3760>"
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

### After both: one parcel, one order.dispatched

```console
$ counts of parcel and of order.dispatched rows for the order
parcels: 1, order.dispatched: 1
```

### The outbox row, read from the database once

```console
$ select topic, payload from outbox_event where topic = 'order.dispatched' for the order
order.dispatched {"system": "private-courier", "orderId": "103", "storeId": "<STORE_DEMO>", "parcelId": "<ID_0865>", "codOrderId": "<ID_3760>", "dispatchedAt": "2026-12-22T06:48:49.873Z", "trackingNumber": "#00000103", "carrierAccountId": "<ACCOUNT_CENTRE>"}
```

### A non-confirmed order is refused: notConfirmed

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261022122921431040"
  ],
  "agentId": "<ACCOUNT_CENTRE>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"88-UDcdpH5ykG/rDkAgbR66NYJpF14"

{
  "dispatchBatchId": "261022163006394368",
  "preflightFailures": [
    {
      "codOrderId": "261022122921431040",
      "reason": "notConfirmed",
      "detail": null
    }
  ]
}
```

### Another business's agentId: 404, nothing written

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "<ID_3760>"
  ],
  "agentId": "<ACCOUNT_SECOND>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"80-/qxgw7qcoY5VO1R+1+CxYl039tk"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/orders/dispatch"
}
```

