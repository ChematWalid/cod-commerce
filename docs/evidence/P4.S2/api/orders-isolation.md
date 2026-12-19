# The other business's owner

Everything above is the first business's. The second business's owner (an Admin session of another business, with its own store) lists, counts, changes and exports in its own scope only: it sees none of the first business's orders, and the first business's ids, stores and exports read as not found or refused.

### Its own orders: none

```http
GET http://127.0.0.1:23100/orders?tab=all
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"9d-T8+8Sowoug5OldgV8FprnGSkw+E"
date: Sat, 05 Dec 2026 13:58:11 GMT

{
  "items": [],
  "pageInfo": {
    "startCursor": null,
    "endCursor": null,
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": {
    "tab": "all",
    "count": 0,
    "capped": false
  }
}
```

### Its own counts: zero everywhere

```http
GET http://127.0.0.1:23100/orders/counts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"ac-F5cteeejwL6VN3DANyboiNzOKmc"
date: Sat, 05 Dec 2026 13:58:11 GMT

[
  {
    "tab": "all",
    "count": 0,
    "capped": false
  },
  {
    "tab": "to-confirm",
    "count": 0,
    "capped": false
  },
  {
    "tab": "callbacks",
    "count": 0,
    "capped": false
  },
  {
    "tab": "ready",
    "count": 0,
    "capped": false
  }
]
```

### The first business's store named in the query: refused

```http
GET http://127.0.0.1:23100/orders?tab=all&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7e-loH5EPcoiyEhSPQURPnxzWVYX7c"
date: Sat, 05 Dec 2026 13:58:11 GMT

{
  "statusCode": 403,
  "code": "order-ops.list-store-refused",
  "message": "You cannot see the orders of this store.",
  "path": "/orders"
}
```

### A bulk change naming the first business's orders: each id not found, nothing changed

```http
POST http://127.0.0.1:23100/orders/bulk
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "254968628510724096",
    "254968676074131456"
  ],
  "status": "confirmed"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"95-XsaIfJLv5BBa4hDTtxAFDs2ZWCw"
date: Sat, 05 Dec 2026 13:58:11 GMT

[
  {
    "id": "254968628510724096",
    "ok": false,
    "code": "order-ops.order-not-found"
  },
  {
    "id": "254968676074131456",
    "ok": false,
    "code": "order-ops.order-not-found"
  }
]
```

### An export of the first business's store: refused

```http
POST http://127.0.0.1:23100/orders/export
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "storeId": "254968353691541504",
  "scope": "all",
  "template": "everything",
  "format": "csv"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"85-yMnP1qZeaVqT4oKzsitNDxfbUGk"
date: Sat, 05 Dec 2026 13:58:11 GMT

{
  "statusCode": 403,
  "code": "order-ops.list-store-refused",
  "message": "You cannot see the orders of this store.",
  "path": "/orders/export"
}
```

### The first business's export job: not found

```http
GET http://127.0.0.1:23100/orders/exports/254969226060632064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"80-8jQXO2rwTo7lg5ckUuI50Ch3x3g"
date: Sat, 05 Dec 2026 13:58:11 GMT

{
  "statusCode": 404,
  "code": "order-ops.export-not-found",
  "message": "Export not found.",
  "path": "/orders/exports/254969226060632064"
}
```

### The first business's pending order is still pending (nothing was changed)

```http
GET http://127.0.0.1:23100/orders?tab=all&q=%2300000020&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3ae-3N6fvD/ZsNhPssGFIVwxuV1FQ8U"
date: Sat, 05 Dec 2026 13:58:11 GMT

{
  "items": [
    {
      "id": "254968628510724096",
      "orderId": "20",
      "orderNumber": "#00000020",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "31",
      "communeOns": 3101,
      "deliveryType": "home",
      "phoneE164": "+213683063265",
      "customerName": "Rania Ouali",
      "itemCount": 1,
      "total": 3650,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-01T10:54:36.642Z",
      "statusSince": "2026-12-01T10:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTAxVDEwOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2Mjg1MTA3MjQwOTYiXQ",
    "endCursor": "WyIyMDI2LTEyLTAxVDEwOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2Mjg1MTA3MjQwOTYiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

