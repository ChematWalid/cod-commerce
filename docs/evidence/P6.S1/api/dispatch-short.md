# POST /orders/dispatch/preflight and /orders/dispatch, short on stock

Orders of this product stop when it is out. The first order sent gets the stock; the check then refuses the second.

### Before: each could go

```http
POST http://127.0.0.1:23100/orders/dispatch/preflight
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "<ORDER_FIRST>",
    "<ORDER_SECOND>"
  ],
  "agentId": "<ACCOUNT_SHORT_COURIER>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"18-VIu4GGC1ei2PL1KCqjJ+TBnYCZQ"
date: Tue, 29 Dec 2026 01:07:25 GMT

{
  "preflightFailures": []
}
```

### The first is sent

```http
POST http://127.0.0.1:23100/orders/dispatch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "<ORDER_FIRST>"
  ],
  "agentId": "<ACCOUNT_SHORT_COURIER>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-VF9lMzIZjW2J1ELhHBpTMuINqYU"
date: Tue, 29 Dec 2026 01:07:25 GMT

{
  "dispatchBatchId": "263472945643393024",
  "preflightFailures": []
}
```

### The second can't go any more

```http
POST http://127.0.0.1:23100/orders/dispatch/preflight
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "<ORDER_SECOND>"
  ],
  "agentId": "<ACCOUNT_SHORT_COURIER>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5f-n0S0sGqcXj1pbwH/CehudDt5Gxk"
date: Tue, 29 Dec 2026 01:07:27 GMT

{
  "preflightFailures": [
    {
      "codOrderId": "<ORDER_SECOND>",
      "reason": "stockShort",
      "detail": null
    }
  ]
}
```

### Sent anyway: refused for the same reason

```http
POST http://127.0.0.1:23100/orders/dispatch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "<ORDER_SECOND>"
  ],
  "agentId": "<ACCOUNT_SHORT_COURIER>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"86-yRy91BDOFcojOTPqy7hZYAVOjRo"
date: Tue, 29 Dec 2026 01:07:27 GMT

{
  "dispatchBatchId": "263472955474841600",
  "preflightFailures": [
    {
      "codOrderId": "<ORDER_SECOND>",
      "reason": "stockShort",
      "detail": null
    }
  ]
}
```

