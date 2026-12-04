# Another business's owner (ADR 0002)

The second business's owner signs in with their own session and channel and names the Arabic store's order and ids. Every answer is the same 404 an unknown id gets, nothing of the order is read or changed, and their own settings lists show nothing of the first business.

### Confirm the other business's order: 404 order-not-found

```http
POST http://127.0.0.1:23100/orders/confirm/254723560155648000
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7e-o8tfhd0rmP+LjyG+wsG4mAxZ8a8"
date: Fri, 04 Dec 2026 21:40:39 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/confirm/254723560155648000"
}
```

### Read its timeline: 404 order-not-found

```http
GET http://127.0.0.1:23100/orders/254723560155648000/timeline
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7f-4BL/q3DLCx0fzkwc32PabeZphAE"
date: Fri, 04 Dec 2026 21:40:39 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/254723560155648000/timeline"
}
```

### Edit one of its cancel reasons: 404 cancel-reason-unknown

```http
PATCH http://127.0.0.1:23100/cancel-reasons/254723571996168192
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Taken over"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"8c-1VK1HgyWrP0zQ57XuUV4I3OrRwQ"
date: Fri, 04 Dec 2026 21:40:39 GMT

{
  "statusCode": 404,
  "code": "order-ops.cancel-reason-unknown",
  "message": "Cancel reason not found.",
  "path": "/cancel-reasons/254723571996168192"
}
```

### Own cancel reasons: an empty list, none of the first business's seven

```http
GET http://127.0.0.1:23100/cancel-reasons
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"
date: Fri, 04 Dec 2026 21:40:39 GMT

[]
```

### Own order settings: the defaults, not the first business's switches

```http
GET http://127.0.0.1:23100/order-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"36-vue/E4ZsggAWJR76yRSh15OL6Uo"
date: Fri, 04 Dec 2026 21:40:39 GMT

{
  "requireCancelReason": false,
  "useLabelStatuses": false
}
```

### The first business's owner reads the same order's timeline as usual

```http
GET http://127.0.0.1:23100/orders/254723560155648000/timeline
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"125-snQdBmJ+lXMfz0z11uN3Pr1nmW0"
date: Fri, 04 Dec 2026 21:40:40 GMT

{
  "statusHistory": [
    {
      "date": "2026-12-04T21:40:28.793Z",
      "status": "pending",
      "duration": 11325
    }
  ],
  "events": [
    {
      "at": "2026-12-04T21:40:36.879Z",
      "kind": "edit",
      "from": null,
      "to": null,
      "actorKind": "staff",
      "actorId": "2",
      "commentId": null,
      "cancelReasonId": null,
      "scheduledAt": null,
      "changedFields": [
        "deviceId"
      ]
    }
  ]
}
```

