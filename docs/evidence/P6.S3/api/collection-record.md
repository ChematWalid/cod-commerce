# POST /finance/cashout/delivery

Records a collection. Needs `finance.collections.record` and `finance.carrier-cash.view`, and `finance.carrier-balance.correct` when it writes money off.

### 500 less than expected, and nobody says why: 422

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "<HELD_KEY>",
  "charges": 1000,
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "amount": 28000,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"ae-FB8bh+QQUf0EEhX1iAFF6aT4Heg"
date: Sat, 02 Jan 2027 07:55:38 GMT

{
  "statusCode": 422,
  "code": "finance.difference-unexplained",
  "message": "The reasons don't add up to the difference. Check each amount, and name the parcels that were not paid."
}
```

### 500 less for another reason, without a note: 422

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "<HELD_KEY>",
  "charges": 1000,
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "amount": 28000,
  "differences": [
    {
      "category": "other",
      "amount": -500
    }
  ],
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"dc-ywVR48cRrqQ2TDRaZs+DUjZqiDU"
date: Sat, 02 Jan 2027 07:55:38 GMT

{
  "statusCode": 422,
  "code": "finance.write-off-note-required",
  "message": "Write a note: this collection has another reason for its difference, gives up or loses in fees more than the money received, or goes into no wallet."
}
```

### Nothing received and all of it written off, by that member: 403

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "<HELD_KEY>",
  "charges": 1000,
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "amount": 0,
  "differences": [
    {
      "category": "other",
      "amount": -28500
    }
  ],
  "note": "They will not pay",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"109-n5PFPBGKORn8lE3FTDV5wqQLpKo"
date: Sat, 02 Jan 2027 07:55:39 GMT

{
  "statusCode": 403,
  "code": "finance.write-off-not-allowed",
  "message": "The owner, or a member who may correct what delivery companies owe, has to record this collection: no money goes into a wallet, or less than what is given up for unpaid parcels and other reasons."
}
```

### One order paid and every other one marked as never paid, by that member: 403

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "<HELD_KEY>",
  "charges": 1000,
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "amount": 2500,
  "differences": [
    {
      "category": "missing-parcels",
      "amount": -26000,
      "orderIds": [
        "<ORDER_PAID_TOO>",
        "<ORDER_BACK>",
        "<ORDER_REFUNDED>",
        "<ORDER_OVERPAID>",
        "<ORDER_REVIEWED>",
        "<ORDER_SWAPPED_FIRST>",
        "<ORDER_LOST_FOUND>",
        "<ORDER_LOST_GIVEN_BACK>"
      ]
    }
  ],
  "note": "They will not pay",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"109-n5PFPBGKORn8lE3FTDV5wqQLpKo"
date: Sat, 02 Jan 2027 07:55:39 GMT

{
  "statusCode": 403,
  "code": "finance.write-off-not-allowed",
  "message": "The owner, or a member who may correct what delivery companies owe, has to record this collection: no money goes into a wallet, or less than what is given up for unpaid parcels and other reasons."
}
```

### The same with its reason

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "<HELD_KEY>",
  "charges": 1000,
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "amount": 28000,
  "differences": [
    {
      "category": "delivery-fees",
      "amount": -500
    }
  ],
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"237-RxMkI58/bmr52eTfuJZJKqjPON0"
date: Sat, 02 Jan 2027 07:55:39 GMT

{
  "id": "<COLLECTION_UNDONE>",
  "carrierAccountId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "coveredAmount": 29500,
  "charges": 1000,
  "expectedAmount": 28500,
  "receivedAmount": 28000,
  "difference": -500,
  "orderCount": 9,
  "startDate": "2027-01-02T07:55:09.219Z",
  "endDate": "2027-01-02T07:55:36.355Z",
  "isOpeningBalance": false,
  "note": null,
  "actorId": "2",
  "occurredAt": "2027-01-02T07:55:39.787Z",
  "createdAt": "2027-01-02T07:55:39.787Z",
  "undoneAt": null,
  "undoneById": null,
  "undoNote": null,
  "differences": [
    {
      "category": "delivery-fees",
      "amount": -500
    }
  ],
  "differenceCategory": "delivery-fees"
}
```

### The same request again: recorded once

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "<HELD_KEY>",
  "charges": 1000,
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "amount": 28000,
  "differences": [
    {
      "category": "delivery-fees",
      "amount": -500
    }
  ],
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"237-RxMkI58/bmr52eTfuJZJKqjPON0"
date: Sat, 02 Jan 2027 07:55:39 GMT

{
  "id": "<COLLECTION_UNDONE>",
  "carrierAccountId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "coveredAmount": 29500,
  "charges": 1000,
  "expectedAmount": 28500,
  "receivedAmount": 28000,
  "difference": -500,
  "orderCount": 9,
  "startDate": "2027-01-02T07:55:09.219Z",
  "endDate": "2027-01-02T07:55:36.355Z",
  "isOpeningBalance": false,
  "note": null,
  "actorId": "2",
  "occurredAt": "2027-01-02T07:55:39.787Z",
  "createdAt": "2027-01-02T07:55:39.787Z",
  "undoneAt": null,
  "undoneById": null,
  "undoNote": null,
  "differences": [
    {
      "category": "delivery-fees",
      "amount": -500
    }
  ],
  "differenceCategory": "delivery-fees"
}
```

### A second request from the older figures: 409, with the new ones

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "<HELD_KEY>",
  "charges": 1000,
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "amount": 28000,
  "differences": [
    {
      "category": "delivery-fees",
      "amount": -500
    }
  ],
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"130-deuRgNam+PTs4tL2pQ/aiYvu2NY"
date: Sat, 02 Jan 2027 07:55:39 GMT

{
  "held": {
    "held": "10500",
    "orderCount": 3,
    "heldKey": "<HELD_KEY>",
    "openCharges": "1430"
  },
  "statusCode": 409,
  "code": "finance.held-changed",
  "message": "What this delivery company holds changed while you were here. Check the new amounts and save again."
}
```

### Money that is still to come: 422

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "<HELD_KEY>",
  "charges": 1000,
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "amount": 28000,
  "differences": [
    {
      "category": "delivery-fees",
      "amount": -500
    }
  ],
  "occurredAt": "2027-01-03T10:00:00+01:00",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"88-HFhz1itq5+utndKAFaXtd7IHTkU"
date: Sat, 02 Jan 2027 07:55:40 GMT

{
  "statusCode": 422,
  "code": "finance.date-in-future",
  "message": "This date and time are still to come. Choose when the money really moved."
}
```

### Received yesterday and typed today: it counts yesterday

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "<HELD_KEY>",
  "charges": 1000,
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "amount": 28000,
  "differences": [
    {
      "category": "delivery-fees",
      "amount": -500
    }
  ],
  "occurredAt": "2027-01-01T10:00:00+01:00",
  "note": "The courier kept its fees",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"24e-RA5H+l4TvKzFER+zCCvCnESWg/I"
date: Sat, 02 Jan 2027 07:55:40 GMT

{
  "id": "<COLLECTION>",
  "carrierAccountId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "coveredAmount": 29500,
  "charges": 1000,
  "expectedAmount": 28500,
  "receivedAmount": 28000,
  "difference": -500,
  "orderCount": 9,
  "startDate": "2027-01-02T07:55:09.219Z",
  "endDate": "2027-01-02T07:55:36.355Z",
  "isOpeningBalance": false,
  "note": "The courier kept its fees",
  "actorId": "2",
  "occurredAt": "2027-01-01T09:00:00.000Z",
  "createdAt": "2027-01-02T07:55:40.453Z",
  "undoneAt": null,
  "undoneById": null,
  "undoNote": null,
  "differences": [
    {
      "category": "delivery-fees",
      "amount": -500
    }
  ],
  "differenceCategory": "delivery-fees"
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "<HELD_KEY>",
  "charges": 1000,
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "amount": 28000,
  "differences": [
    {
      "category": "delivery-fees",
      "amount": -500
    }
  ],
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"83-21ganeG6mN0fd3uRCIbjOsEo2dA"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.282Z",
  "path": "/finance/cashout/delivery"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "<HELD_KEY>",
  "charges": 1000,
  "leaveOutOrderIds": [
    "<ORDER_WAITING>",
    "<ORDER_WAITING_TOO>",
    "<ORDER_OLDER>"
  ],
  "amount": 28000,
  "differences": [
    {
      "category": "delivery-fees",
      "amount": -500
    }
  ],
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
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

### One wrong request again and again: 429

```http
POST http://127.0.0.1:23100/finance/cashout/delivery
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER>",
  "walletId": "<WALLET_CASH>",
  "heldKey": "older-figures",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 429 Too Many Requests
retry-after: 1
content-type: application/json; charset=utf-8
etag: W/"7b-LlvFc2rik76Sc08SZPOT6sF5PpU"
date: Sat, 02 Jan 2027 07:55:49 GMT

{
  "statusCode": 429,
  "message": "Too many requests. Try again later.",
  "retryAfterSeconds": 1,
  "path": "/finance/cashout/delivery"
}
```

