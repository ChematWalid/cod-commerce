# Order actions: /orders/…

The merchant's actions on an order, by its public id (ADR 0003), each answering the order as it now stands. `confirm` is idempotent; `cancel` takes `{cancelReasonId?, note?}` and the business's cancel policy decides what is required (422 otherwise); `PATCH /orders/:id` restores (`pending`), confirms, cancels or sets a custom order status by name; `schedule` books a callback; `trust-device` and `mark-spam` are staff flags. The business's switch `requireCancelReason` is on for the refusals, the restore and the status calls, and off for the one cancel that needs nothing, as the transcript shows (the switch is written in `custom-status.md` and in this file).

### Confirm a pending order: 200, confirmed

```http
POST http://127.0.0.1:23100/orders/confirm/254723535048544256
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"115-UHsz2sxTuBIbkOpsG9ypsI8NqBc"
date: Fri, 04 Dec 2026 21:40:34 GMT

{
  "id": "254723535048544256",
  "orderNumber": "#00000001",
  "storeId": "<STORE_DEMO>",
  "status": "confirmed",
  "customStatus": null,
  "statusSince": "2026-12-04T21:40:34.681Z",
  "scheduledAt": null,
  "confirmedAt": "2026-12-04T21:40:34.681Z",
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### Confirm it again: the same answer, no second transition

```http
POST http://127.0.0.1:23100/orders/confirm/254723535048544256
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"115-UHsz2sxTuBIbkOpsG9ypsI8NqBc"
date: Fri, 04 Dec 2026 21:40:34 GMT

{
  "id": "254723535048544256",
  "orderNumber": "#00000001",
  "storeId": "<STORE_DEMO>",
  "status": "confirmed",
  "customStatus": null,
  "statusSince": "2026-12-04T21:40:34.681Z",
  "scheduledAt": null,
  "confirmedAt": "2026-12-04T21:40:34.681Z",
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### An order id nobody has: 404 order-not-found

```http
POST http://127.0.0.1:23100/orders/confirm/999999999999999999
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7e-r27vKger1mUYAsY+XZidwRAK6LA"
date: Fri, 04 Dec 2026 21:40:35 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/confirm/999999999999999999"
}
```

### With the cancel policy on, a cancel without a reason: 422 cancel-reason-required

```http
POST http://127.0.0.1:23100/orders/cancel/254723540475973632
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"8b-gzk+AKOsfCkTg9RK0sj3QIokxX0"
date: Fri, 04 Dec 2026 21:40:35 GMT

{
  "statusCode": 422,
  "code": "order-ops.cancel-reason-required",
  "message": "Choose a cancel reason.",
  "path": "/orders/cancel/254723540475973632"
}
```

### A reason that asks for a note, sent without one: 422 cancel-note-required

```http
POST http://127.0.0.1:23100/orders/cancel/254723540475973632
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "cancelReasonId": "254723572109414400"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"92-S0P1xX7e2/sHLw3ZvuKO1vPI440"
date: Fri, 04 Dec 2026 21:40:35 GMT

{
  "statusCode": 422,
  "code": "order-ops.cancel-note-required",
  "message": "This cancel reason needs a note.",
  "path": "/orders/cancel/254723540475973632"
}
```

### That reason with its note: 200, canceled, the reason recorded

```http
POST http://127.0.0.1:23100/orders/cancel/254723540475973632
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "cancelReasonId": "254723572109414400",
  "note": "The buyer asked for another address"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"10e-2CbPJEDWF7vv8U77vsWcruMaTbQ"
date: Fri, 04 Dec 2026 21:40:35 GMT

{
  "id": "254723540475973632",
  "orderNumber": "#00000002",
  "storeId": "<STORE_DEMO>",
  "status": "canceled",
  "customStatus": null,
  "statusSince": "2026-12-04T21:40:35.511Z",
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": "254723572109414400",
  "isSpam": false,
  "warnings": []
}
```

### Restore the canceled order: PATCH status pending, 200

```http
PATCH http://127.0.0.1:23100/orders/254723540475973632
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "status": "pending"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"fd-W49vCnhv/9SKW/ZSSbXxTg9+vmo"
date: Fri, 04 Dec 2026 21:40:35 GMT

{
  "id": "254723540475973632",
  "orderNumber": "#00000002",
  "storeId": "<STORE_DEMO>",
  "status": "pending",
  "customStatus": null,
  "statusSince": "2026-12-04T21:40:35.756Z",
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### Turn the policy off: 200

```http
PUT http://127.0.0.1:23100/order-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "requireCancelReason": false,
  "useLabelStatuses": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"35-xxUFCyvux/s/K5YcmudEKxLepwo"
date: Fri, 04 Dec 2026 21:40:35 GMT

{
  "requireCancelReason": false,
  "useLabelStatuses": true
}
```

### With the policy off a cancel needs nothing: 200, canceled, no reason

```http
POST http://127.0.0.1:23100/orders/cancel/254723545593024512
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"fe-I34079yU184632ngQ+ylpjG0JLM"
date: Fri, 04 Dec 2026 21:40:36 GMT

{
  "id": "254723545593024512",
  "orderNumber": "#00000003",
  "storeId": "<STORE_DEMO>",
  "status": "canceled",
  "customStatus": null,
  "statusSince": "2026-12-04T21:40:36.098Z",
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### Turn the policy back on: 200

```http
PUT http://127.0.0.1:23100/order-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "requireCancelReason": true,
  "useLabelStatuses": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"34-7rKTG2QC9rQ4ZGNUsbfMOCz5b3Y"
date: Fri, 04 Dec 2026 21:40:36 GMT

{
  "requireCancelReason": true,
  "useLabelStatuses": true
}
```

### PATCH with a custom order status by name: 200, the status and its colour on the order

```http
PATCH http://127.0.0.1:23100/orders/254723550437445632
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "status": "No answer twice"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13d-uixH+hu2oi0goBGxg7eAAe04VGc"
date: Fri, 04 Dec 2026 21:40:36 GMT

{
  "id": "254723550437445632",
  "orderNumber": "#00000004",
  "storeId": "<STORE_DEMO>",
  "status": "pending",
  "customStatus": {
    "id": "254723578493145088",
    "name": "No answer twice",
    "color": "amber"
  },
  "statusSince": "2026-12-04T21:40:26.472Z",
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### PATCH with a Tracking label name: 422 (a label is not an order status)

```http
PATCH http://127.0.0.1:23100/orders/254723550437445632
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "status": "Fragile"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"91-W1o/V3tDAKnQio5vinQHNnpNjks"
date: Fri, 04 Dec 2026 21:40:36 GMT

{
  "statusCode": 422,
  "code": "order-ops.order-status-unknown",
  "message": "This status cannot be set on an order.",
  "path": "/orders/254723550437445632"
}
```

### Schedule a callback in the past: 400 invalid-input

```http
POST http://127.0.0.1:23100/orders/schedule/254723555323809792
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "scheduleDate": "2020-01-01T00:00:00Z"
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"8f-OG99YBaSutw4XEhWpmYzxmk5Nuk"
date: Fri, 04 Dec 2026 21:40:36 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/schedule/254723555323809792"
}
```

### Schedule a callback tomorrow: 200, scheduled

```http
POST http://127.0.0.1:23100/orders/schedule/254723555323809792
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "scheduleDate": "2026-12-05T21:40:36.630Z"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"115-cmKYjk40G59qMFeUMdEhm0kkp+E"
date: Fri, 04 Dec 2026 21:40:36 GMT

{
  "id": "254723555323809792",
  "orderNumber": "#00000005",
  "storeId": "<STORE_DEMO>",
  "status": "scheduled",
  "customStatus": null,
  "statusSince": "2026-12-04T21:40:36.726Z",
  "scheduledAt": "2026-12-05T21:40:36.630Z",
  "confirmedAt": null,
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### Trust the order's device: 200

```http
POST http://127.0.0.1:23100/orders/254723560155648000/trust-device
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"fd-92xzjbW8qAWsVNfBHshZMmQd4y0"
date: Fri, 04 Dec 2026 21:40:36 GMT

{
  "id": "254723560155648000",
  "orderNumber": "#00000006",
  "storeId": "<STORE_DEMO>",
  "status": "pending",
  "customStatus": null,
  "statusSince": "2026-12-04T21:40:28.793Z",
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### Trust it again: 200, the same answer

```http
POST http://127.0.0.1:23100/orders/254723560155648000/trust-device
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"fd-92xzjbW8qAWsVNfBHshZMmQd4y0"
date: Fri, 04 Dec 2026 21:40:37 GMT

{
  "id": "254723560155648000",
  "orderNumber": "#00000006",
  "storeId": "<STORE_DEMO>",
  "status": "pending",
  "customStatus": null,
  "statusSince": "2026-12-04T21:40:28.793Z",
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### Mark a pending order as spam: 200, isSpam

```http
POST http://127.0.0.1:23100/orders/254723565260115968/mark-spam
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"fc-l3JqtRkJ39w1yHG0O8labuV0JMs"
date: Fri, 04 Dec 2026 21:40:37 GMT

{
  "id": "254723565260115968",
  "orderNumber": "#00000007",
  "storeId": "<STORE_DEMO>",
  "status": "pending",
  "customStatus": null,
  "statusSince": "2026-12-04T21:40:29.999Z",
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "isSpam": true,
  "warnings": []
}
```

### Mark a confirmed order as spam: 409 order-not-pending

```http
POST http://127.0.0.1:23100/orders/254723535048544256/mark-spam
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"92-14bZeLcIgT2PCmpGVfz7n+aJWqE"
date: Fri, 04 Dec 2026 21:40:37 GMT

{
  "statusCode": 409,
  "code": "order-ops.order-not-pending",
  "message": "This order is no longer pending.",
  "path": "/orders/254723535048544256/mark-spam"
}
```

### An unknown status name: 422 order-status-unknown

```http
PATCH http://127.0.0.1:23100/orders/254723565260115968
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "status": "dispatched"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"91-x1+0qElNEEsQycxMc919YuvrReY"
date: Fri, 04 Dec 2026 21:40:37 GMT

{
  "statusCode": 422,
  "code": "order-ops.order-status-unknown",
  "message": "This status cannot be set on an order.",
  "path": "/orders/254723565260115968"
}
```

