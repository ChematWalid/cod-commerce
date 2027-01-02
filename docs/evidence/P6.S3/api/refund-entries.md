# POST /finance/refunds/:id/entries

Pays a refund (`finance.refunds.record`), corrects a payment or lowers the amount (`finance.refunds.correct`). Also needs `finance.refunds.view`.

### Paid in part

```http
POST http://127.0.0.1:23100/finance/refunds/<REFUND_OF_REFUNDED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "payment",
  "amount": 1500,
  "walletId": "<WALLET_CASH>",
  "method": "cash",
  "occurredAt": "2027-01-02T07:55:23Z",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2f-r61oF1arKx7DrzDdOM+IufziUbY"
date: Sat, 02 Jan 2027 07:55:23 GMT

{
  "id": "<REFUND_PAYMENT>",
  "isOverdrawn": false
}
```

### The same request again: paid once

```http
POST http://127.0.0.1:23100/finance/refunds/<REFUND_OF_REFUNDED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "payment",
  "amount": 1500,
  "walletId": "<WALLET_CASH>",
  "method": "cash",
  "occurredAt": "2027-01-02T07:55:23Z",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2f-r61oF1arKx7DrzDdOM+IufziUbY"
date: Sat, 02 Jan 2027 07:55:24 GMT

{
  "id": "<REFUND_PAYMENT>",
  "isOverdrawn": false
}
```

### More than is still owed: 409

```http
POST http://127.0.0.1:23100/finance/refunds/<REFUND_OF_REFUNDED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "payment",
  "amount": 501,
  "walletId": "<WALLET_CASH>",
  "method": "cash",
  "occurredAt": "2027-01-02T07:55:24Z",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"35d-k1WDhQ09frAplnMr1S2rU2KKqtw"
date: Sat, 02 Jan 2027 07:55:24 GMT

{
  "refund": {
    "id": "<REFUND_OF_REFUNDED>",
    "storeId": "<STORE_DEMO>",
    "codOrderId": "<ORDER_REFUNDED>",
    "orderNumber": "#00000007",
    "returnId": "<RETURN_OF_REFUNDED>",
    "dueAt": "2027-01-02T07:55:21.746Z",
    "state": "owed",
    "proposed": 2000,
    "amount": 2000,
    "paid": 1500,
    "left": 500,
    "heldElsewhere": 0,
    "leftForOrder": null,
    "toReview": false,
    "ceiling": null,
    "entries": [
      {
        "id": "265025158945705984",
        "kind": "proposal",
        "amount": 2000,
        "occurredAt": "2027-01-02T07:55:21.822Z",
        "walletId": null,
        "method": null,
        "correctsId": null,
        "actorId": null,
        "note": null
      },
      {
        "id": "<REFUND_PAYMENT>",
        "kind": "payment",
        "amount": 1500,
        "occurredAt": "2027-01-02T07:55:23.000Z",
        "walletId": "<WALLET_CASH>",
        "method": "cash",
        "correctsId": null,
        "actorId": "2",
        "note": null
      }
    ]
  },
  "statusCode": 409,
  "code": "finance.more-than-owed",
  "message": "You can't pay more than is still owed to this buyer. Reload the page to see the amount."
}
```

### 500 of that payment was never given

```http
POST http://127.0.0.1:23100/finance/refunds/<REFUND_OF_REFUNDED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "correction",
  "correctsId": "<REFUND_PAYMENT>",
  "amount": 500,
  "note": "Counted twice",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-x0dUnW9G8Y0rpxGatzFWvND7OXs"
date: Sat, 02 Jan 2027 07:55:24 GMT

{
  "id": "265025169330798592"
}
```

### The amount was worked out again since the member saw it: 409, with the refund as it is

```http
POST http://127.0.0.1:23100/finance/refunds/<REFUND_OF_REFUNDED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "amount",
  "amount": 1500,
  "seen": 1000,
  "note": "A shirt was worn",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"41d-UrWsefKCvXM4T436uioY86lIQwg"
date: Sat, 02 Jan 2027 07:55:24 GMT

{
  "refund": {
    "id": "<REFUND_OF_REFUNDED>",
    "storeId": "<STORE_DEMO>",
    "codOrderId": "<ORDER_REFUNDED>",
    "orderNumber": "#00000007",
    "returnId": "<RETURN_OF_REFUNDED>",
    "dueAt": "2027-01-02T07:55:21.746Z",
    "state": "owed",
    "proposed": 2000,
    "amount": 2000,
    "paid": 1000,
    "left": 1000,
    "heldElsewhere": 0,
    "leftForOrder": null,
    "toReview": false,
    "ceiling": null,
    "entries": [
      {
        "id": "265025158945705984",
        "kind": "proposal",
        "amount": 2000,
        "occurredAt": "2027-01-02T07:55:21.822Z",
        "walletId": null,
        "method": null,
        "correctsId": null,
        "actorId": null,
        "note": null
      },
      {
        "id": "<REFUND_PAYMENT>",
        "kind": "payment",
        "amount": 1500,
        "occurredAt": "2027-01-02T07:55:23.000Z",
        "walletId": "<WALLET_CASH>",
        "method": "cash",
        "correctsId": null,
        "actorId": "2",
        "note": null
      },
      {
        "id": "265025169330798592",
        "kind": "correction",
        "amount": 500,
        "occurredAt": "2027-01-02T07:55:23.000Z",
        "walletId": null,
        "method": null,
        "correctsId": "<REFUND_PAYMENT>",
        "actorId": "2",
        "note": "Counted twice"
      }
    ]
  },
  "statusCode": 409,
  "code": "finance.refund-changed",
  "message": "The amount worked out for this refund changed. Check it again before saving."
}
```

### Above what was worked out: 422

```http
POST http://127.0.0.1:23100/finance/refunds/<REFUND_OF_REFUNDED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "amount",
  "amount": 2001,
  "seen": 2000,
  "note": "More",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"7f-04np3N/UN9tKUHIF/RnMK5ocV5g"
date: Sat, 02 Jan 2027 07:55:24 GMT

{
  "statusCode": 422,
  "code": "finance.refund-above-proposal",
  "message": "A refund can't be more than the amount worked out for it."
}
```

### Lowered, with its reason

```http
POST http://127.0.0.1:23100/finance/refunds/<REFUND_OF_REFUNDED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "amount",
  "amount": 1000,
  "seen": 2000,
  "note": "A shirt was worn",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-LRP5e2kpIm5ndkxAFJ/J8Viyix4"
date: Sat, 02 Jan 2027 07:55:24 GMT

{
  "id": "265025170639421440"
}
```

### The buyer already has that money from another refund of the order: 409

```http
POST http://127.0.0.1:23100/finance/refunds/<REFUND_OF_OVERPAID>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "payment",
  "amount": 1000,
  "walletId": "<WALLET_CASH>",
  "method": "cash",
  "occurredAt": "2027-01-02T07:55:32Z",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"29a-F42iZJh17tldMhoy1OS7gnobRpQ"
date: Sat, 02 Jan 2027 07:55:32 GMT

{
  "refund": {
    "id": "<REFUND_OF_OVERPAID>",
    "storeId": "<STORE_DEMO>",
    "codOrderId": "<ORDER_OVERPAID>",
    "orderNumber": "#00000008",
    "returnId": "<RETURN_OF_OVERPAID>",
    "dueAt": "2027-01-02T07:55:30.381Z",
    "state": "settled",
    "proposed": 1000,
    "amount": 1000,
    "paid": 0,
    "left": 0,
    "heldElsewhere": 1000,
    "leftForOrder": 0,
    "toReview": false,
    "ceiling": null,
    "entries": [
      {
        "id": "265025195163521024",
        "kind": "proposal",
        "amount": 1000,
        "occurredAt": "2027-01-02T07:55:30.457Z",
        "walletId": null,
        "method": null,
        "correctsId": null,
        "actorId": null,
        "note": null
      }
    ]
  },
  "statusCode": 409,
  "code": "finance.more-than-owed",
  "message": "You can't pay this much: 1,000 DA was already given for this order on another refund."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/refunds/<REFUND_OF_REFUNDED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "payment",
  "amount": 1,
  "walletId": "<WALLET_CASH>",
  "method": "cash",
  "occurredAt": "2027-01-02T07:55:24Z",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"95-36VFwG/ZylxSNRHDI1NU2IlT5s4"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.836Z",
  "path": "/finance/refunds/<REFUND_OF_REFUNDED>/entries"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/refunds/<REFUND_OF_REFUNDED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "payment",
  "amount": 1,
  "walletId": "<WALLET_CASH>",
  "method": "cash",
  "occurredAt": "2027-01-02T07:55:24Z",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"5b-N8VgVXcuC13xvOmZLkiM/1p5DaM"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 404,
  "code": "finance.refund-not-found",
  "message": "This refund was not found."
}
```

