# GET /finance/wallets

The wallets of the business. Any permission that names a wallet opens it; the balances need `finance.wallets.view` and `inventory.buy-prices`.

### The first look makes the default wallet

```http
GET http://127.0.0.1:23100/finance/wallets
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"85-u0gxxL8ky22YDnNNn0L4MgYgRys"
date: Sat, 02 Jan 2027 07:54:48 GMT

{
  "wallets": [
    {
      "id": "<WALLET_CASH>",
      "name": null,
      "currency": "DZD",
      "isDefault": true,
      "isArchived": false,
      "balance": "0"
    }
  ],
  "capital": []
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/wallets
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7a-5s5mXBBo8JBt/PuMWkZ0P7lGzv0"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.473Z",
  "path": "/finance/wallets"
}
```

