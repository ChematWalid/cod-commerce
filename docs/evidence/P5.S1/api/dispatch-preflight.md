# POST /orders/dispatch/preflight

The orders a dispatch would refuse now, and why. It writes nothing and asks no carrier. A wrong phone, an unknown wilaya and an unknown commune are planted by SQL.

### One order per reason: notConfirmed, wrongPhone, provinceUnavailable, townUnavailable, noCarrier, notFound

```http
POST http://127.0.0.1:23100/orders/dispatch/preflight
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

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1d2-ozD1ItTu7tuAiKfCdmHslAWwTVc"

{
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

### An account whose sign-in the carrier refused (planted by SQL): carrierAuthFailed

```http
POST http://127.0.0.1:23100/orders/dispatch/preflight
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "<ID_3760>"
  ],
  "agentId": "<ACCOUNT_EXPRESS>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"66-qLPUm7KGGkgDfur8qWWY5yUo7EE"

{
  "preflightFailures": [
    {
      "codOrderId": "<ID_3760>",
      "reason": "carrierAuthFailed",
      "detail": null
    }
  ]
}
```

### An account of a system with no adapter (planted by SQL): carrierUnavailable

```http
POST http://127.0.0.1:23100/orders/dispatch/preflight
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "<ID_3760>"
  ],
  "agentId": "<ACCOUNT_EXPRESS>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"67-q53mCuEL4ddJ5W3ehUF7grbNLRo"

{
  "preflightFailures": [
    {
      "codOrderId": "<ID_3760>",
      "reason": "carrierUnavailable",
      "detail": null
    }
  ]
}
```

### Another business's agentId: 404

```http
POST http://127.0.0.1:23100/orders/dispatch/preflight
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
etag: W/"8a-jcDtvGJKiYkMTn4zBV9ssN7Oby8"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/orders/dispatch/preflight"
}
```

