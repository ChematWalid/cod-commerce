# GET /finance/money-map

Where the money is now. Needs `finance.carrier-cash.view` or `inventory.buy-prices`, and tells each reader only what they may see.

### The owner sees every figure

```http
GET http://127.0.0.1:23100/finance/money-map
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1c6-AExvrWm+4XYQvbH1OC2GyHOzSfs"
date: Sat, 02 Jan 2027 07:55:41 GMT

{
  "atCarriers": "9070",
  "onTheRoad": "0",
  "lastCollection": {
    "id": "<COLLECTION>",
    "occurredAt": "2027-01-01T09:00:00.000Z",
    "receivedAmount": 28000
  },
  "inStock": "36900",
  "unitsWithoutPrice": 0,
  "workingMoney": "45970",
  "wallets": [
    {
      "id": "<WALLET_CASH>",
      "name": null,
      "currency": "DZD",
      "isDefault": true,
      "isArchived": false,
      "balance": "408500"
    },
    {
      "id": "<WALLET_BANK>",
      "name": "Bank account",
      "currency": "DZD",
      "isDefault": false,
      "isArchived": false,
      "balance": "46500"
    }
  ]
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/money-map
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7c-sZgkNJ6KtK7XoXz13YuMYg9G72s"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.445Z",
  "path": "/finance/money-map"
}
```

