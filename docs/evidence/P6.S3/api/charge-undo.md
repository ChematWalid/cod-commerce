# POST /finance/carriers/:agentId/charges/:entryId/undo

Undoes a payment of charges. Needs `finance.collections.undo` and `finance.carrier-cash.view`.

### That payment did not happen

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/<CHARGE_PAYMENT>/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "note": "It was never paid",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-wubBVUKKdEyyOf4C+be78LitvYc"
date: Sat, 02 Jan 2027 07:55:37 GMT

{
  "id": "265025226071343104"
}
```

### Undone again: 409

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/<CHARGE_PAYMENT>/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "note": "Again",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"66-BLqDXe4/FXLsfUOkcLf5zozxwxs"
date: Sat, 02 Jan 2027 07:55:37 GMT

{
  "statusCode": 409,
  "code": "finance.charge-already-undone",
  "message": "This payment was already undone."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/<CHARGE_PAYMENT>/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "note": "It was never paid",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"ae-t640kQbNmBsL0kgn/jZ1S/2STNA"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.107Z",
  "path": "/finance/carriers/<COURIER>/charges/<CHARGE_PAYMENT>/undo"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/<CHARGE_PAYMENT>/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "note": "It was never paid",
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

