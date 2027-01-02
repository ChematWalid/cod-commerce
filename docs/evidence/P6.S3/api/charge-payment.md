# POST /finance/carriers/:agentId/charges/payments

Pays charges from a wallet. Needs `finance.carrier-charges.pay` and `finance.carrier-cash.view`.

### Paid from the cash

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/payments
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "walletId": "<WALLET_CASH>",
  "amount": 400,
  "note": "Paid at the desk",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2f-QU2FNg95glKb3ufByOJBiAX2b0U"
date: Sat, 02 Jan 2027 07:55:37 GMT

{
  "id": "<CHARGE_PAYMENT>",
  "isOverdrawn": false
}
```

### More than is open: 409

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/payments
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "walletId": "<WALLET_CASH>",
  "amount": 100000,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"9f-E57xOXECo+fmmbzt3QHpkzmrJHc"
date: Sat, 02 Jan 2027 07:55:37 GMT

{
  "statusCode": 409,
  "code": "finance.charge-above-open",
  "message": "You can't pay more than you owe this delivery company now. Reload the page to see the amount."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/payments
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "walletId": "<WALLET_CASH>",
  "amount": 400,
  "note": "Paid at the desk",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9f-EO2UULstkRKgm65pQYXLqKUcO6s"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.066Z",
  "path": "/finance/carriers/<COURIER>/charges/payments"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/payments
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "walletId": "<WALLET_CASH>",
  "amount": 400,
  "note": "Paid at the desk",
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

