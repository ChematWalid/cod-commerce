# POST /finance/movements

Records money in or out of a wallet. Needs `finance.entries.record`, for capital `finance.wallets.correct`.

### The owner puts money in

```http
POST http://127.0.0.1:23100/finance/movements
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "capital-add",
  "walletId": "<WALLET_CASH>",
  "amount": 500000,
  "note": "Starting cash",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2f-Qsy5+0GE/Q5+Tu9Y4awUFHdPaHo"
date: Sat, 02 Jan 2027 07:54:48 GMT

{
  "id": "265025020718219264",
  "isOverdrawn": false
}
```

### More is spent than the wallet holds: saved, and said

```http
POST http://127.0.0.1:23100/finance/movements
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "spend",
  "walletId": "<WALLET_BANK>",
  "amount": 3000,
  "note": "Parcel bags",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2e-DfLpxxIWT6uDQ/Aq43cSeknfxLk"
date: Sat, 02 Jan 2027 07:54:48 GMT

{
  "id": "265025021146038272",
  "isOverdrawn": true
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/movements
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "capital-add",
  "walletId": "<WALLET_CASH>",
  "amount": 500000,
  "note": "Starting cash",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7c-SssDKMrJFzO6Lq/VxzDmXuyspKc"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.596Z",
  "path": "/finance/movements"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/movements
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "capital-add",
  "walletId": "<WALLET_CASH>",
  "amount": 500000,
  "note": "Starting cash",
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

