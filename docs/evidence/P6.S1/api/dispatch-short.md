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
date: Mon, 28 Dec 2026 15:47:21 GMT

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
etag: W/"3f-+QJMCzpIVn79Ata9HsyFKxetnOA"
date: Mon, 28 Dec 2026 15:47:21 GMT

{
  "dispatchBatchId": "263332002126630912",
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
etag: W/"5f-9UfUZegNl2TbY3tpM8n7oOdnUZo"
date: Mon, 28 Dec 2026 15:47:24 GMT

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
etag: W/"86-EudKK7ik2F/7Ef73um4p4SRvGYQ"
date: Mon, 28 Dec 2026 15:47:24 GMT

{
  "dispatchBatchId": "263332011819667456",
  "preflightFailures": [
    {
      "codOrderId": "<ORDER_SECOND>",
      "reason": "stockShort",
      "detail": null
    }
  ]
}
```

