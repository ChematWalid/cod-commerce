# POST /finance/wallets

Adds a wallet. Needs `finance.wallets.manage`.

### A second wallet

```http
POST http://127.0.0.1:23100/finance/wallets
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Bank",
  "currency": "DZD",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"6d-yT1JWg7ptFvMSX0lkgEnMY0FT40"
date: Sat, 02 Jan 2027 07:54:48 GMT

{
  "id": "<WALLET_BANK>",
  "name": "Bank",
  "currency": "DZD",
  "isDefault": false,
  "isArchived": false,
  "balance": "0"
}
```

### The same request again: the same wallet

```http
POST http://127.0.0.1:23100/finance/wallets
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Bank",
  "currency": "DZD",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"6d-yT1JWg7ptFvMSX0lkgEnMY0FT40"
date: Sat, 02 Jan 2027 07:54:48 GMT

{
  "id": "<WALLET_BANK>",
  "name": "Bank",
  "currency": "DZD",
  "isDefault": false,
  "isArchived": false,
  "balance": "0"
}
```

### The same key with another body: 422

```http
POST http://127.0.0.1:23100/finance/wallets
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Post office",
  "currency": "DZD",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"94-W0onNc/TjUlBByR+VCB3c/ppsSk"
date: Sat, 02 Jan 2027 07:54:48 GMT

{
  "statusCode": 422,
  "code": "finance.idempotency-key-reused",
  "message": "This form was already used for something else. Reload the page and try again."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/wallets
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Bank",
  "currency": "DZD",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7a-/294RXmDtVcBXGBCun/28Ch1Tfg"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.517Z",
  "path": "/finance/wallets"
}
```

### A business that has as many wallets as it may have: 409

```http
POST http://127.0.0.1:23100/finance/wallets
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "One more",
  "currency": "DZD",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"bb-jmaysoE9Mz2y0QwBXrYYIilqwco"
date: Sat, 02 Jan 2027 07:58:33 GMT

{
  "statusCode": 409,
  "code": "finance.wallet-limit-reached",
  "message": "You have as many wallets as you can have, archived ones included. Bring an archived wallet back and rename it instead."
}
```

