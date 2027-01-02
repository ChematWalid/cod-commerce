# GET /finance/transactions

The ledger. Needs `finance.wallets.view` and `inventory.buy-prices`.

### Everything that happened in the bank wallet

```http
GET http://127.0.0.1:23100/finance/transactions?walletIds=<WALLET_BANK>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"401-lmnafA1As+FdvZ1emclfAJiTVXs"
date: Sat, 02 Jan 2027 07:54:49 GMT

{
  "rows": [
    {
      "id": "265025022450466816",
      "occurredAt": "2027-01-02T07:54:49.279Z",
      "walletId": "<WALLET_BANK>",
      "type": "balance-correction",
      "amount": -500,
      "currency": "DZD",
      "groupId": null,
      "storeId": null,
      "codOrderId": null,
      "carrierAccountId": null,
      "itemName": null,
      "quantity": null,
      "actorId": "2",
      "note": "The bank statement says so"
    },
    {
      "id": "265025021615800320",
      "occurredAt": "2027-01-02T07:54:49.079Z",
      "walletId": "<WALLET_BANK>",
      "type": "transfer-in",
      "amount": 50000,
      "currency": "DZD",
      "groupId": "265025021611606016",
      "storeId": null,
      "codOrderId": null,
      "carrierAccountId": null,
      "itemName": null,
      "quantity": null,
      "actorId": "2",
      "note": null
    },
    {
      "id": "265025021146038272",
      "occurredAt": "2027-01-02T07:54:48.967Z",
      "walletId": "<WALLET_BANK>",
      "type": "spend",
      "amount": -3000,
      "currency": "DZD",
      "groupId": null,
      "storeId": null,
      "codOrderId": null,
      "carrierAccountId": null,
      "itemName": null,
      "quantity": null,
      "actorId": "2",
      "note": "Parcel bags"
    }
  ],
  "totals": [
    {
      "currency": "DZD",
      "in": "50000",
      "out": "3500",
      "net": "46500"
    }
  ],
  "nextCursor": null,
  "members": {
    "2": "Demo Owner"
  }
}
```

### A last day before the first: 422

```http
GET http://127.0.0.1:23100/finance/transactions?from=2026-12-31&to=2026-12-01
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-aKedbPoEayFUoaMKImB5UZBEqW8"
date: Sat, 02 Jan 2027 07:54:49 GMT

{
  "statusCode": 422,
  "code": "finance.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/transactions?walletIds=<WALLET_BANK>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9c-UiQpGQOaJQuiKlCC/DGGLWoS+4U"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.715Z",
  "path": "/finance/transactions?walletIds=<WALLET_BANK>"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/finance/transactions?walletIds=<WALLET_BANK>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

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

