# PATCH /finance/wallets/:id

Renames, archives or brings back a wallet. Needs `finance.wallets.manage`.

### Renamed

```http
PATCH http://127.0.0.1:23100/finance/wallets/<WALLET_BANK>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Bank account",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"75-wJ9EZcHBa5tLgAPWEFlHeYsr91o"
date: Sat, 02 Jan 2027 07:54:48 GMT

{
  "id": "<WALLET_BANK>",
  "name": "Bank account",
  "currency": "DZD",
  "isDefault": false,
  "isArchived": false,
  "balance": "0"
}
```

### The default wallet is never archived: 409

```http
PATCH http://127.0.0.1:23100/finance/wallets/<WALLET_CASH>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "archived": true,
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"71-8kGmDBOmbS++LgvIBHRNpNtL0+w"
date: Sat, 02 Jan 2027 07:54:48 GMT

{
  "statusCode": 409,
  "code": "finance.wallet-is-default",
  "message": "This is your main wallet. It can't be archived."
}
```

### A member without a finance permission: 403

```http
PATCH http://127.0.0.1:23100/finance/wallets/<WALLET_BANK>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Bank account",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8d-HeHrwgV9niUMmh2t1hlUph1KVZQ"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.556Z",
  "path": "/finance/wallets/<WALLET_BANK>"
}
```

### Another business names it: 404

```http
PATCH http://127.0.0.1:23100/finance/wallets/<WALLET_BANK>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Bank account",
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

