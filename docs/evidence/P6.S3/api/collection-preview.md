# POST /finance/cashout/delivery/preview

Works a collection or an opening balance out and saves nothing. Needs `finance.collections.record`, for an opening balance `finance.carrier-balance.correct`, and `finance.carrier-cash.view`.

### What is expected, with some of the charges taken from it

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "heldKey": "<HELD_KEY>",
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "charges": 1000
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b6-hwhvgZFQ4t8RXxvy6S/fpZIVjxE"
date: Sat, 02 Jan 2027 07:55:38 GMT

{
  "coveredAmount": 29500,
  "charges": 1000,
  "expectedAmount": 28500,
  "receivedAmount": 28500,
  "difference": 0,
  "orderCount": 9,
  "unpaidAmount": 0,
  "unexplained": 0,
  "needsNote": false,
  "isAllowed": true
}
```

### 800 less, 500 of it explained

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "heldKey": "<HELD_KEY>",
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "charges": 1000,
  "amount": 27700,
  "differences": [
    {
      "category": "delivery-fees",
      "amount": -500
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"bc-3zFWbS5ona4O30E5F4W5zhg0CVQ"
date: Sat, 02 Jan 2027 07:55:38 GMT

{
  "coveredAmount": 29500,
  "charges": 1000,
  "expectedAmount": 28500,
  "receivedAmount": 27700,
  "difference": -800,
  "orderCount": 9,
  "unpaidAmount": 0,
  "unexplained": -300,
  "needsNote": false,
  "isAllowed": true
}
```

### Worked out from older figures: 409, with the new ones

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "heldKey": "older-figures"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"131-0fAAAv8rTP/nt1g79SZXMuEZtC4"
date: Sat, 02 Jan 2027 07:55:38 GMT

{
  "held": {
    "held": "40000",
    "orderCount": 12,
    "heldKey": "<HELD_KEY>",
    "openCharges": "2430"
  },
  "statusCode": 409,
  "code": "finance.held-changed",
  "message": "What this delivery company holds changed while you were here. Check the new amounts and save again."
}
```

### Into no wallet, asked by a member who only records collections

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "heldKey": "<HELD_KEY>",
  "walletId": null
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b7-qiTOCjfAJVn0tUUgKDrD9vhI0pU"
date: Sat, 02 Jan 2027 07:55:39 GMT

{
  "coveredAmount": 40000,
  "charges": 2430,
  "expectedAmount": 37570,
  "receivedAmount": 37570,
  "difference": 0,
  "orderCount": 12,
  "unpaidAmount": 0,
  "unexplained": 0,
  "needsNote": true,
  "isAllowed": false
}
```

### What an opening balance would settle

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER_OPENED>",
  "deliveredBefore": "2027-01-02",
  "heldKey": "<HELD_KEY>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"af-XKI1yRaba7XuVKOlIrERd8P6D2Q"
date: Sat, 02 Jan 2027 07:55:40 GMT

{
  "coveredAmount": 3500,
  "charges": 0,
  "expectedAmount": 3500,
  "receivedAmount": 3500,
  "difference": 0,
  "orderCount": 1,
  "unpaidAmount": 0,
  "unexplained": 0,
  "needsNote": true,
  "isAllowed": true
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "heldKey": "<HELD_KEY>",
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ]
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8b-/eKr9rK32HJs3KdQNJ/m6vGBe20"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.239Z",
  "path": "/finance/cashout/delivery/preview"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "heldKey": "<HELD_KEY>",
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ]
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"66-rLJGc447wyUc9QS9UFEzR94g8L0"
date: Sat, 02 Jan 2027 07:55:46 GMT

{
  "statusCode": 404,
  "code": "finance.carrier-not-found",
  "message": "This delivery company was not found."
}
```

### More previews than one member may ask for in a minute: 429

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "heldKey": "<HELD_KEY>"
}

HTTP/1.1 429 Too Many Requests
retry-after: 1
content-type: application/json; charset=utf-8
etag: W/"83-La1iR38M6PqFSI+IlEJWdPJXk2U"
date: Sat, 02 Jan 2027 07:55:47 GMT

{
  "statusCode": 429,
  "message": "Too many requests. Try again later.",
  "retryAfterSeconds": 1,
  "path": "/finance/cashout/delivery/preview"
}
```

