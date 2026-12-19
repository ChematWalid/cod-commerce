# PATCH /orders/:id: the row's Confirm button

The list's Confirm button sends `PATCH /orders/:id {status: confirmed}` (P4.S1); the cancel row action opens the reason dialog first. The call answers the order as it now stands, and the tab counts follow.

### Confirm one pending order from the API

```http
PATCH http://127.0.0.1:23100/orders/254968653869486080
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "status": "confirmed"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"115-zOSaXfXcOyBh+oRorr/5VJ10Cw4"
date: Sat, 05 Dec 2026 13:54:47 GMT

{
  "id": "254968653869486080",
  "orderNumber": "#00000026",
  "storeId": "254968353691541504",
  "status": "confirmed",
  "customStatus": null,
  "statusSince": "2026-12-05T13:54:47.156Z",
  "scheduledAt": null,
  "confirmedAt": "2026-12-05T13:54:47.156Z",
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### The counts after: one more Ready, one fewer To confirm

```http
GET http://127.0.0.1:23100/orders/counts?storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"af-nGq5fx9vvoKUHKx2GiL/VoI4ufU"
date: Sat, 05 Dec 2026 13:54:47 GMT

[
  {
    "tab": "all",
    "count": 34,
    "capped": false
  },
  {
    "tab": "to-confirm",
    "count": 12,
    "capped": false
  },
  {
    "tab": "callbacks",
    "count": 3,
    "capped": false
  },
  {
    "tab": "ready",
    "count": 11,
    "capped": false
  }
]
```

