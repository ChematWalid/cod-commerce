# POST /expenses

Adds a cost and books what is already due. Needs `finance.expenses.add`, from a wallet also `finance.entries.record`.

### A rent from today on, from a wallet: the first one is booked at once

```http
POST http://127.0.0.1:23100/expenses
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "schedule": "monthly",
  "category": "rent",
  "name": "Storage room",
  "amount": 8000,
  "startsOn": "2027-01-02",
  "walletId": "<WALLET_CASH>",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2e-e3QvymZJKcvVbuqCk0gAeTNshzY"
date: Sat, 02 Jan 2027 09:39:24 GMT

{
  "id": "<COST_STORAGE>",
  "isOverdrawn": true
}
```

### The same request again: the same cost

```http
POST http://127.0.0.1:23100/expenses
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "schedule": "monthly",
  "category": "rent",
  "name": "Storage room",
  "amount": 8000,
  "startsOn": "2027-01-02",
  "walletId": "<WALLET_CASH>",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2e-e3QvymZJKcvVbuqCk0gAeTNshzY"
date: Sat, 02 Jan 2027 09:39:24 GMT

{
  "id": "<COST_STORAGE>",
  "isOverdrawn": true
}
```

### A cost per order takes no wallet: 422

```http
POST http://127.0.0.1:23100/expenses
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "schedule": "per-order",
  "category": "packaging",
  "name": "Ribbon",
  "amount": 5,
  "startsOn": "2027-01-02",
  "walletId": "<WALLET_CASH>",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-aKedbPoEayFUoaMKImB5UZBEqW8"
date: Sat, 02 Jan 2027 09:39:24 GMT

{
  "statusCode": 422,
  "code": "finance.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/expenses
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "schedule": "monthly",
  "category": "rent",
  "name": "Storage room",
  "amount": 8000,
  "startsOn": "2027-01-02",
  "walletId": "<WALLET_CASH>",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"73-+WlqAwW3ovvkocv/iR8VmjvU5AI"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:28.665Z",
  "path": "/expenses"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/expenses
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "schedule": "monthly",
  "category": "rent",
  "name": "Storage room",
  "amount": 8000,
  "startsOn": "2027-01-02",
  "walletId": "<WALLET_CASH>",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"5b-7eQ/fiLH4qMc1eNzmrc87Dxq+Vk"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 404,
  "code": "finance.wallet-not-found",
  "message": "This wallet was not found."
}
```

### From no wallet, with `finance.expenses.add`: 201

```http
POST http://127.0.0.1:23100/expenses
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "schedule": "once",
  "category": "other",
  "name": "Market stand",
  "amount": 600,
  "startsOn": "2027-01-02",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-CjrTxy05XjgLrU4i5bNzGI0CYGU"
date: Sat, 02 Jan 2027 09:39:31 GMT

{
  "id": "265051371533762560"
}
```

### From a wallet without `finance.entries.record`: 403

```http
POST http://127.0.0.1:23100/expenses
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "schedule": "once",
  "category": "other",
  "name": "Market stand",
  "amount": 600,
  "startsOn": "2027-01-02",
  "walletId": "<WALLET_CASH>",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"73-Arod22EDM29n+0tNoK1Wo6ueBqM"
date: Sat, 02 Jan 2027 09:39:31 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:31.494Z",
  "path": "/expenses"
}
```

