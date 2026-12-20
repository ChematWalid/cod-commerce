# Custom statuses: /custom-status

A business's own statuses, of two kinds: an `order` status a merchant sets from the Orders page, and a `label`, a coloured Tracking label buyers never see. Colour is one of nine names. A name is unique per kind and business (409), and never an API status name (`pending`, `confirmed`, …).

### No custom statuses yet: 200, an empty list

```http
GET http://127.0.0.1:23100/custom-status
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"
date: Fri, 04 Dec 2026 21:40:33 GMT

[]
```

### An order status: 201

```http
POST http://127.0.0.1:23100/custom-status
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "No answer twice",
  "description": "Called twice, nobody picked up",
  "color": "amber"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"92-c91wfU6AmgE9atr80PKDcSVy0c4"
date: Fri, 04 Dec 2026 21:40:33 GMT

{
  "name": "No answer twice",
  "description": "Called twice, nobody picked up",
  "color": "amber",
  "kind": "order",
  "isActive": true,
  "id": "254723578493145088"
}
```

### A Tracking label: 201

```http
POST http://127.0.0.1:23100/custom-status
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Fragile",
  "color": "red",
  "kind": "label"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"6a-6C0HUPsqjRs2Ecj14Iu/wsaD0sM"
date: Fri, 04 Dec 2026 21:40:33 GMT

{
  "name": "Fragile",
  "description": "",
  "color": "red",
  "kind": "label",
  "isActive": true,
  "id": "254723579155845120"
}
```

### The same name and kind again: 409 name-taken

```http
POST http://127.0.0.1:23100/custom-status
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Fragile",
  "color": "blue",
  "kind": "label"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"6f-F8THm7TR9qUycY7zyavGgFLNe6Y"
date: Fri, 04 Dec 2026 21:40:33 GMT

{
  "statusCode": 409,
  "code": "order-ops.name-taken",
  "message": "This name is already used.",
  "path": "/custom-status"
}
```

### An API status name: 400 invalid-input

```http
POST http://127.0.0.1:23100/custom-status
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "confirmed",
  "color": "green"
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"7a-0NnVKiRZQHARO8hmA/MvRrtYyCo"
date: Fri, 04 Dec 2026 21:40:34 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/custom-status"
}
```

### Edit a status's colour: 200

```http
PATCH http://127.0.0.1:23100/custom-status/254723579155845120
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "color": "orange"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6d-W+ED12fA3KIMHwrQNLUGNuE+XUQ"
date: Fri, 04 Dec 2026 21:40:34 GMT

{
  "id": "254723579155845120",
  "kind": "label",
  "name": "Fragile",
  "description": "",
  "color": "orange",
  "isActive": true
}
```

### The list: both rows

```http
GET http://127.0.0.1:23100/custom-status
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"102-Tpc1vmpupK1WlwF5EJ364p0o8As"
date: Fri, 04 Dec 2026 21:40:34 GMT

[
  {
    "id": "254723578493145088",
    "kind": "order",
    "name": "No answer twice",
    "description": "Called twice, nobody picked up",
    "color": "amber",
    "isActive": true
  },
  {
    "id": "254723579155845120",
    "kind": "label",
    "name": "Fragile",
    "description": "",
    "color": "orange",
    "isActive": true
  }
]
```

### Turn on both switches: 200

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
date: Fri, 04 Dec 2026 21:40:34 GMT

{
  "requireCancelReason": true,
  "useLabelStatuses": true
}
```

### Read back: both on

```http
GET http://127.0.0.1:23100/order-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"34-7rKTG2QC9rQ4ZGNUsbfMOCz5b3Y"
date: Fri, 04 Dec 2026 21:40:34 GMT

{
  "requireCancelReason": true,
  "useLabelStatuses": true
}
```

