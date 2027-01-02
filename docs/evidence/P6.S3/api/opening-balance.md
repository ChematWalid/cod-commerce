# POST /finance/cashout/delivery/opening-balance

Settles what was paid out before the app was used. Needs `finance.carrier-balance.correct` and `finance.carrier-cash.view`.

### What was delivered before today was paid out already; no wallet moves

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/opening-balance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER_OPENED>",
  "deliveredBefore": "2027-01-02",
  "heldKey": "<HELD_KEY>",
  "note": "Paid out before we used the app",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"205-Xt15lFHD8zIHgmeGPX2JkAj0glQ"
date: Sat, 02 Jan 2027 07:55:40 GMT

{
  "id": "<COLLECTION_OPENING>",
  "carrierAccountId": "<COURIER_OPENED>",
  "walletId": null,
  "coveredAmount": 3500,
  "charges": 0,
  "expectedAmount": 3500,
  "receivedAmount": 3500,
  "difference": 0,
  "orderCount": 1,
  "startDate": "2026-12-31T07:55:18.908Z",
  "endDate": "2026-12-31T07:55:18.908Z",
  "isOpeningBalance": true,
  "note": "Paid out before we used the app",
  "actorId": "2",
  "occurredAt": "2027-01-02T07:55:40.737Z",
  "createdAt": "2027-01-02T07:55:40.737Z",
  "undoneAt": null,
  "undoneById": null,
  "undoNote": null,
  "differences": [],
  "differenceCategory": null
}
```

### A second one: 409

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/opening-balance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER_OPENED>",
  "deliveredBefore": "2027-01-02",
  "heldKey": "<HELD_KEY>",
  "note": "Again",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"a3-/+PZucdY9EWHdQeAzB7w19pDN84"
date: Sat, 02 Jan 2027 07:55:40 GMT

{
  "statusCode": 409,
  "code": "finance.opening-balance-recorded",
  "message": "This delivery company already has an opening balance. Undo it first to record another one."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/opening-balance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER_OPENED>",
  "deliveredBefore": "2027-01-02",
  "heldKey": "<HELD_KEY>",
  "note": "Paid out before we used the app",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"93-JzYP6c9UVEZ+etXxHOYCN9oE2fM"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.362Z",
  "path": "/finance/cashout/delivery/opening-balance"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/opening-balance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "deliveryAgentId": "<COURIER_OPENED>",
  "deliveredBefore": "2027-01-02",
  "heldKey": "<HELD_KEY>",
  "note": "Paid out before we used the app",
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

