# POST /finance/compensations/:id/entries

What is expected, received, given back or kept for a lost parcel. Needs `finance.compensations.record` or `finance.compensations.correct`, and `finance.carrier-cash.view`.

### What is expected for the lost parcel

```http
POST http://127.0.0.1:23100/finance/compensations/<COMPENSATION_LOST_EXPECTED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "amount",
  "amount": 3500,
  "seen": null,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-/U+j1SCGfq5NO3I1VPLKwa5rWHc"
date: Sat, 02 Jan 2027 07:55:33 GMT

{
  "id": "265025205921906688"
}
```

### A colleague changed it since this member saw none: 409, with the compensation as it is

```http
POST http://127.0.0.1:23100/finance/compensations/<COMPENSATION_LOST_EXPECTED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "amount",
  "amount": 3200,
  "seen": null,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"299-Is/FlmrqNqqVTu3KOIdbUZeN674"
date: Sat, 02 Jan 2027 07:55:33 GMT

{
  "compensation": {
    "id": "<COMPENSATION_LOST_EXPECTED>",
    "storeId": "<STORE_DEMO>",
    "codOrderId": "<ORDER_LOST_EXPECTED>",
    "orderNumber": "#00000013",
    "parcelId": "<PARCEL_LOST_EXPECTED>",
    "carrierAccountId": "<COURIER>",
    "lostAt": "2027-01-02T07:55:11.365Z",
    "state": "owed",
    "isReversed": false,
    "amount": 3500,
    "received": 0,
    "givenBack": 0,
    "kept": 0,
    "left": 3500,
    "entries": [
      {
        "id": "265025205921906688",
        "kind": "amount",
        "amount": 3500,
        "occurredAt": "2027-01-02T07:55:33.022Z",
        "walletId": null,
        "method": null,
        "correctsId": null,
        "actorId": "2",
        "note": null
      }
    ]
  },
  "statusCode": 409,
  "code": "finance.compensation-changed",
  "message": "The amount expected for this parcel changed. Check it again before saving."
}
```

### Lowered without a note: 422

```http
POST http://127.0.0.1:23100/finance/compensations/<COMPENSATION_LOST_EXPECTED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "amount",
  "amount": 3000,
  "seen": 3500,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"74-cb0aNSu2tGjBaNDRC4C8y0iJ7ak"
date: Sat, 02 Jan 2027 07:55:33 GMT

{
  "statusCode": 422,
  "code": "finance.compensation-note-required",
  "message": "Add a note that says why you expect less."
}
```

### Lowered, with a note

```http
POST http://127.0.0.1:23100/finance/compensations/<COMPENSATION_LOST_EXPECTED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "amount",
  "amount": 3000,
  "seen": 3500,
  "note": "The contract says 3 000",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-mfRBgFfEiW8+iw66aXWRlYvv8zA"
date: Sat, 02 Jan 2027 07:55:33 GMT

{
  "id": "265025207201169408"
}
```

### Given back while the parcel is still lost: 409

```http
POST http://127.0.0.1:23100/finance/compensations/<COMPENSATION_LOST_EXPECTED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "given-back",
  "amount": 3000,
  "walletId": null,
  "occurredAt": "2027-01-02T07:55:33Z",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"98-074fTBev/mze/ySkNzPA3Vxu584"
date: Sat, 02 Jan 2027 07:55:33 GMT

{
  "statusCode": 409,
  "code": "finance.compensation-not-reversed",
  "message": "This parcel is still marked as lost, so there is nothing to give back or keep."
}
```

### The company pays for another lost parcel

```http
POST http://127.0.0.1:23100/finance/compensations/<COMPENSATION_LOST_RECEIVED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "payment",
  "amount": 3000,
  "walletId": "<WALLET_CASH>",
  "method": "cash",
  "occurredAt": "2027-01-02T07:55:33Z",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2f-+3UoA7pMkxSYJ6oUshrqtr5gt78"
date: Sat, 02 Jan 2027 07:55:33 GMT

{
  "id": "265025208274911232",
  "isOverdrawn": false
}
```

### A third one was found: the company takes its money from the next payout

```http
POST http://127.0.0.1:23100/finance/compensations/<COMPENSATION_LOST_GIVEN_BACK>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "given-back",
  "amount": 2000,
  "walletId": null,
  "occurredAt": "2027-01-02T07:55:36Z",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-GC2nojrjxkq1DCAbbo4bGW4f8/s"
date: Sat, 02 Jan 2027 07:55:36 GMT

{
  "id": "265025221138841600"
}
```

### The rest is kept, as agreed

```http
POST http://127.0.0.1:23100/finance/compensations/<COMPENSATION_LOST_GIVEN_BACK>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "kept",
  "amount": 1000,
  "note": "For the delay",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-zc606U01EBymT64zrIDrAtczjG4"
date: Sat, 02 Jan 2027 07:55:36 GMT

{
  "id": "265025221591826432"
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/compensations/<COMPENSATION_LOST_RECEIVED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "payment",
  "amount": 3000,
  "walletId": "<WALLET_CASH>",
  "method": "cash",
  "occurredAt": "2027-01-02T07:55:33Z",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9b-WqGQ5g3VCy0uIGZyLcJcf12xtBg"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.913Z",
  "path": "/finance/compensations/<COMPENSATION_LOST_RECEIVED>/entries"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/compensations/<COMPENSATION_LOST_RECEIVED>/entries
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "payment",
  "amount": 3000,
  "walletId": "<WALLET_CASH>",
  "method": "cash",
  "occurredAt": "2027-01-02T07:55:33Z",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"67-Q+klGDBRiA97qTS6glowBc65YRc"
date: Sat, 02 Jan 2027 07:55:46 GMT

{
  "statusCode": 404,
  "code": "finance.compensation-not-found",
  "message": "This compensation was not found."
}
```

