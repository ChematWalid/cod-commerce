# POST /finance/wallets/:id/balance

Records what a wallet really holds. Needs `finance.wallets.correct`, `finance.wallets.view` and `inventory.buy-prices`.

### The bank holds 500 less than the entries say

```http
POST http://127.0.0.1:23100/finance/wallets/<WALLET_BANK>/balance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "actual": 46500,
  "note": "The bank statement says so",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1b-RHFZwZN2U7ovzNOle/n8ZLHLXHc"
date: Sat, 02 Jan 2027 07:54:49 GMT

{
  "id": "265025022450466816"
}
```

### Counted again, and right: nothing is written

```http
POST http://127.0.0.1:23100/finance/wallets/<WALLET_BANK>/balance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "actual": 46500,
  "note": "Counted again",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b-yHl5CkQW7JVvNHB+r5i4h6FZPGk"
date: Sat, 02 Jan 2027 07:54:49 GMT

{
  "id": null
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/wallets/<WALLET_BANK>/balance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "actual": 46500,
  "note": "The bank statement says so",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"95-OKHHa86L5xoB8RUGevseL1kFSCk"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.676Z",
  "path": "/finance/wallets/<WALLET_BANK>/balance"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/wallets/<WALLET_BANK>/balance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "actual": 46500,
  "note": "The bank statement says so",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"5b-7eQ/fiLH4qMc1eNzmrc87Dxq+Vk"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 404,
  "code": "finance.wallet-not-found",
  "message": "This wallet was not found."
}
```

