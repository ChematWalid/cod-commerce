# Timeline and comments: /orders/:id/timeline and /orders/:id/comments

An order's status history with the time spent in each stage and its events (staff only), and the staff comments on it: `orders.view` reads, `orders.comment` adds, `orders.comments.delete` removes (soft delete, 204).

### The timeline of the confirmed order: its stages and events

```http
GET http://127.0.0.1:23100/orders/254723535048544256/timeline
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"172-JJ+IKINcIzA5OOoqSyAk5TqQvSQ"
date: Fri, 04 Dec 2026 21:40:37 GMT

{
  "statusHistory": [
    {
      "date": "2026-12-04T21:40:22.577Z",
      "status": "pending",
      "duration": 12104
    },
    {
      "date": "2026-12-04T21:40:34.681Z",
      "status": "confirmed",
      "duration": 2769
    }
  ],
  "events": [
    {
      "at": "2026-12-04T21:40:34.681Z",
      "kind": "status",
      "from": "pending",
      "to": "confirmed",
      "actorKind": "staff",
      "actorId": "2",
      "commentId": null,
      "cancelReasonId": null,
      "scheduledAt": null,
      "changedFields": []
    }
  ]
}
```

### No comments yet: 200, an empty list

```http
GET http://127.0.0.1:23100/orders/254723535048544256/comments
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"
date: Fri, 04 Dec 2026 21:40:37 GMT

[]
```

### Add a comment: 201 (the author is the signed-in administrator)

```http
POST http://127.0.0.1:23100/orders/254723535048544256/comments
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "body": "Buyer asked to be called after 5 pm"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"7e-CTNWjVTobTqdtvkhvA1kwFy+CT8"
date: Fri, 04 Dec 2026 21:40:37 GMT

{
  "id": "254723595312304128",
  "body": "Buyer asked to be called after 5 pm",
  "authorId": "2",
  "createdAt": "2026-12-04T21:40:37.652Z"
}
```

### An empty comment: 400 invalid-input

```http
POST http://127.0.0.1:23100/orders/254723535048544256/comments
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "body": "   "
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"8f-oAbz+cySRgbkE2N7zMZzMvY7W4Y"
date: Fri, 04 Dec 2026 21:40:37 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/254723535048544256/comments"
}
```

### The comments: one

```http
GET http://127.0.0.1:23100/orders/254723535048544256/comments
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"80-nQTm3nH72ahQ/M8d70GWotBnl4o"
date: Fri, 04 Dec 2026 21:40:37 GMT

[
  {
    "id": "254723595312304128",
    "body": "Buyer asked to be called after 5 pm",
    "authorId": "2",
    "createdAt": "2026-12-04T21:40:37.652Z"
  }
]
```

### Delete the comment: 204, no body

```http
DELETE http://127.0.0.1:23100/orders/254723535048544256/comments/254723595312304128
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 204 No Content
date: Fri, 04 Dec 2026 21:40:38 GMT
```

### Delete it again: 404 comment-not-found

```http
DELETE http://127.0.0.1:23100/orders/254723535048544256/comments/254723595312304128
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"96-xifZCHRgl+7n9bbXX98g3SLmsOw"
date: Fri, 04 Dec 2026 21:40:38 GMT

{
  "statusCode": 404,
  "code": "order-ops.comment-not-found",
  "message": "Comment not found.",
  "path": "/orders/254723535048544256/comments/254723595312304128"
}
```

### The comments after the delete: none

```http
GET http://127.0.0.1:23100/orders/254723535048544256/comments
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"
date: Fri, 04 Dec 2026 21:40:38 GMT

[]
```

