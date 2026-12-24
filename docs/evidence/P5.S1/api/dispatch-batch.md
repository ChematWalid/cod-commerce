# GET /orders/dispatch/:batchId

The results of a batch, for the member who made it; `pending` empties as the carriers answer.

### The mixed batch: five refused orders (the unknown id of the POST is left out: a poll lists only orders in reach)

```http
GET http://127.0.0.1:23100/orders/dispatch/261022148112420864
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"354-ZsxQ+E9iWt5s2dUF9Q3lXHpJSvA"

{
  "dispatchBatchId": "261022148112420864",
  "dispatchedOrders": [
    "<ID_3760>"
  ],
  "nonDispatchedOrders": [
    "261022122921431040",
    "261022126209765376",
    "261022130852859904",
    "261022135512731648",
    "261022140092911616"
  ],
  "wrongPhone": [
    "261022126209765376"
  ],
  "provinceUnavailable": [
    "261022130852859904"
  ],
  "townUnavailable": [
    "261022135512731648"
  ],
  "stockShort": [],
  "carrierAuthFailed": [],
  "carrierRateLimited": [],
  "senderBalanceRequired": [],
  "validationQueued": [],
  "failureReasons": [
    {
      "detail": null,
      "reason": "notConfirmed",
      "codOrderId": "261022122921431040"
    },
    {
      "detail": null,
      "reason": "wrongPhone",
      "codOrderId": "261022126209765376"
    },
    {
      "detail": null,
      "reason": "provinceUnavailable",
      "codOrderId": "261022130852859904"
    },
    {
      "detail": null,
      "reason": "townUnavailable",
      "codOrderId": "261022135512731648"
    },
    {
      "detail": null,
      "reason": "noCarrier",
      "codOrderId": "261022140092911616"
    }
  ],
  "pending": []
}
```

### The other business's owner on this batch: 404

```http
GET http://127.0.0.1:23100/orders/dispatch/261022148112420864
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"81-unNjM5OWhwI9P4kF76OixqtVeRQ"

{
  "statusCode": 404,
  "code": "carriers.batch-not-found",
  "message": "Dispatch not found.",
  "path": "/orders/dispatch/261022148112420864"
}
```

