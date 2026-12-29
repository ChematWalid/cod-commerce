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
date: Tue, 29 Dec 2026 00:42:23 GMT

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
etag: W/"3f-ETjXe+8VMtzRSpwqOgwyzUvy7eY"
date: Tue, 29 Dec 2026 00:42:23 GMT

{
  "dispatchBatchId": "263466646830583808",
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
etag: W/"5f-vUMNyoUzbRsvCUc2Ruhj1/hweXk"
date: Tue, 29 Dec 2026 00:42:25 GMT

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
etag: W/"86-6Cqn46zzos/5VoIaZGQZdOrTKpw"
date: Tue, 29 Dec 2026 00:42:25 GMT

{
  "dispatchBatchId": "263466656720752640",
  "preflightFailures": [
    {
      "codOrderId": "<ORDER_SECOND>",
      "reason": "stockShort",
      "detail": null
    }
  ]
}
```

