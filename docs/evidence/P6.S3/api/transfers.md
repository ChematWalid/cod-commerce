# POST /finance/transfers

Moves money between two wallets. Needs `finance.transfers.record`.

### From the cash to the bank

```http
POST http://127.0.0.1:23100/finance/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "fromWalletId": "<WALLET_CASH>",
  "toWalletId": "<WALLET_BANK>",
  "amount": 50000,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2f-GT9uSON+IkRj9FpyfMwb2bEqGfo"
date: Sat, 02 Jan 2027 07:54:49 GMT

{
  "id": "265025021611606016",
  "isOverdrawn": false
}
```

### To the same wallet: 422

```http
POST http://127.0.0.1:23100/finance/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "fromWalletId": "<WALLET_CASH>",
  "toWalletId": "<WALLET_CASH>",
  "amount": 1,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"59-GU+m/Vn74PfWDbBJQ0dzaMVvgCY"
date: Sat, 02 Jan 2027 07:54:49 GMT

{
  "statusCode": 422,
  "code": "finance.same-wallet",
  "message": "Choose two different wallets."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "fromWalletId": "<WALLET_CASH>",
  "toWalletId": "<WALLET_BANK>",
  "amount": 50000,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7c-QPDthgLAgB0ueJ/Ms6h0pTz0nPI"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.637Z",
  "path": "/finance/transfers"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/transfers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "fromWalletId": "<WALLET_CASH>",
  "toWalletId": "<WALLET_BANK>",
  "amount": 50000,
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

