# POST /orders/bulk

A status change for up to 100 orders, one by one as `PATCH /orders/:id` (D4210). It always answers `200` with a result per id in request order: `ok`, or the refusal's `code` for that order only. A delivered order cannot be confirmed; an id that is not the caller's to act on reads as not found, never as another business's order. The guard asks `orders.view`; each order's own permission is checked on its store.

### Confirm five orders: three change, a delivered one and an unknown id are refused

```http
POST http://127.0.0.1:23100/orders/bulk
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "254968658428694528",
    "254968662417477632",
    "254968667215761408",
    "254968567496183808",
    "9000000000000000001"
  ],
  "status": "confirmed"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"10b-iTp3zwow5wnuXGYBEa3ZbO8rvUo"
date: Sat, 05 Dec 2026 13:54:46 GMT

[
  {
    "id": "254968658428694528",
    "ok": true
  },
  {
    "id": "254968662417477632",
    "ok": true
  },
  {
    "id": "254968667215761408",
    "ok": true
  },
  {
    "id": "254968567496183808",
    "ok": false,
    "code": "order-ops.illegal-transition"
  },
  {
    "id": "9000000000000000001",
    "ok": false,
    "code": "order-ops.order-not-found"
  }
]
```

### No ids: 400

```http
POST http://127.0.0.1:23100/orders/bulk
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [],
  "status": "confirmed"
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"78-lq/5M2FVhWHE2XHN1pl+1xVle8Y"
date: Sat, 05 Dec 2026 13:54:46 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/bulk"
}
```

### The same ids twice: each is changed once (the second call finds them confirmed)

```http
POST http://127.0.0.1:23100/orders/bulk
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "254968658428694528",
    "254968658428694528"
  ],
  "status": "confirmed"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"27-E2EwJrMqOWtimZXtb0WZHAXukCk"
date: Sat, 05 Dec 2026 13:54:46 GMT

[
  {
    "id": "254968658428694528",
    "ok": true
  }
]
```

### The counts after: three orders moved from To confirm to Ready

```http
GET http://127.0.0.1:23100/orders/counts?storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"af-p2/xfIgEFglE7Sgzd67vDQzbLn8"
date: Sat, 05 Dec 2026 13:54:46 GMT

[
  {
    "tab": "all",
    "count": 34,
    "capped": false
  },
  {
    "tab": "to-confirm",
    "count": 13,
    "capped": false
  },
  {
    "tab": "callbacks",
    "count": 3,
    "capped": false
  },
  {
    "tab": "ready",
    "count": 10,
    "capped": false
  }
]
```

