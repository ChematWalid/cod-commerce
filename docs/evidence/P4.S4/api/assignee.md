# Manual and bulk assign: POST /orders/assignee

`{orderIds, assigneeId}` hands 1 to 100 distinct orders to one member, or `assigneeId: null` takes them back (D4416): one outcome per order in request order, `assigned`, `unchanged`, `not-found` (another business's, an unknown or an unreachable order), `refused` (the member cannot see the order's store) or `failed`. A manual assign ignores the member's limit and pause. The guard asks `orders.edit`; each order needs `orders.edit` and `orders.view-all` on its own store (403 when no store holds both); the assignee must be an active member of the business (422 `distribution.assignee-not-eligible`), the body must hold distinct ids (422 `distribution.invalid-input`).

### One order to the orders clerk, who is paused: assigned (a pause does not stop a manual assign)

```http
POST http://127.0.0.1:23100/orders/assignee
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderIds": [
    "<ORDER_O1>"
  ],
  "assigneeId": "5"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"43-r+9x34mwsW+rFF+C7bgnRQ/fc7k"
date: Sun, 20 Dec 2026 08:47:28 GMT

{
  "results": [
    {
      "orderId": "<ORDER_O1>",
      "outcome": "assigned"
    }
  ]
}
```

### The same again: unchanged, nothing written

```http
POST http://127.0.0.1:23100/orders/assignee
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderIds": [
    "<ORDER_O1>"
  ],
  "assigneeId": "5"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"44-B0qvfZ+diEcOOk8myDTodKCZqPU"
date: Sun, 20 Dec 2026 08:47:28 GMT

{
  "results": [
    {
      "orderId": "<ORDER_O1>",
      "outcome": "unchanged"
    }
  ]
}
```

### Bulk to Karim: assigned, refused (he cannot see the English store), not-found (an id that is no order), unchanged (already his)

```http
POST http://127.0.0.1:23100/orders/assignee
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderIds": [
    "<ORDER_O3>",
    "<ORDER_O8>",
    "1000000000000000001",
    "<ORDER_O2>"
  ],
  "assigneeId": "10"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"e7-89/WQkSn8pr7wngPr0ob7PmcSK4"
date: Sun, 20 Dec 2026 08:47:29 GMT

{
  "results": [
    {
      "orderId": "<ORDER_O3>",
      "outcome": "assigned"
    },
    {
      "orderId": "<ORDER_O8>",
      "outcome": "refused"
    },
    {
      "orderId": "1000000000000000001",
      "outcome": "not-found"
    },
    {
      "orderId": "<ORDER_O2>",
      "outcome": "unchanged"
    }
  ]
}
```

### Take the first order back: assigneeId null, assigned (the order is now unassigned)

```http
POST http://127.0.0.1:23100/orders/assignee
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderIds": [
    "<ORDER_O1>"
  ],
  "assigneeId": null
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"43-r+9x34mwsW+rFF+C7bgnRQ/fc7k"
date: Sun, 20 Dec 2026 08:47:29 GMT

{
  "results": [
    {
      "orderId": "<ORDER_O1>",
      "outcome": "assigned"
    }
  ]
}
```

### An assignee who is another business's member: 422 assignee-not-eligible, nothing written

```http
POST http://127.0.0.1:23100/orders/assignee
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderIds": [
    "<ORDER_O3>"
  ],
  "assigneeId": "3"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"8a-uyRr85i4cHMiFXkbj59cogc5czI"
date: Sun, 20 Dec 2026 08:47:29 GMT

{
  "statusCode": 422,
  "code": "distribution.assignee-not-eligible",
  "message": "Choose an active member of your team.",
  "path": "/orders/assignee"
}
```

### The same order twice: 422 invalid-input

```http
POST http://127.0.0.1:23100/orders/assignee
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderIds": [
    "<ORDER_O3>",
    "<ORDER_O3>"
  ],
  "assigneeId": "10"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"7f-7jTeks21TdWvSY04NCqGtVaatHU"
date: Sun, 20 Dec 2026 08:47:29 GMT

{
  "statusCode": 422,
  "code": "distribution.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/assignee"
}
```

### No order: 422 invalid-input

```http
POST http://127.0.0.1:23100/orders/assignee
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderIds": [],
  "assigneeId": null
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"7f-7jTeks21TdWvSY04NCqGtVaatHU"
date: Sun, 20 Dec 2026 08:47:29 GMT

{
  "statusCode": 422,
  "code": "distribution.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/assignee"
}
```

### Karim holds orders.edit but not orders.view-all on any store: 403, nothing read

```http
POST http://127.0.0.1:23100/orders/assignee
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderIds": [
    "<ORDER_O2>"
  ],
  "assigneeId": "10"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7a-vGr4nPc68bQFV+tifOhm45FWiJM"
date: Sun, 20 Dec 2026 08:47:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-20T08:47:29.923Z",
  "path": "/orders/assignee"
}
```

