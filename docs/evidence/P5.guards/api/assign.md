# POST /orders/assignee

A delivered, cancelled or returned order is refused (issue 618); the others of the same call are assigned.

### A delivered order and an open one

```http
POST http://127.0.0.1:23100/orders/assignee
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "orderIds": [
    "261763460033937408",
    "261763462714097664"
  ],
  "assigneeId": "5"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"78-5j//vjnhnTj6L9Q/h2Yj+Or44xY"

{
  "results": [
    {
      "orderId": "261763460033937408",
      "outcome": "refused"
    },
    {
      "orderId": "261763462714097664",
      "outcome": "assigned"
    }
  ]
}
```

### Another business: nothing is found

```http
POST http://127.0.0.1:23100/orders/assignee
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "orderIds": [
    "261763460033937408"
  ],
  "assigneeId": null
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"44-0tFSztm/QSp0ecdZi7afm57/9Lk"

{
  "results": [
    {
      "orderId": "261763460033937408",
      "outcome": "not-found"
    }
  ]
}
```

