# GET /expenses

The costs of the business. Needs `finance.expenses.view`.

### Every cost, the newest first

```http
GET http://127.0.0.1:23100/expenses
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7c0-69UVjzbINBa08MtNCu9IL3oDLG0"
date: Sat, 02 Jan 2027 09:39:24 GMT

{
  "rows": [
    {
      "id": "265049866541989888",
      "schedule": "monthly",
      "category": "other",
      "name": "Studio insurance",
      "storeId": null,
      "productId": null,
      "productName": null,
      "walletId": null,
      "startsOn": "2027-01-12",
      "nextDueOn": "2027-01-12",
      "endsOn": null,
      "isEnded": false,
      "amount": 3000,
      "amounts": [
        {
          "amount": 3000,
          "validFrom": "2027-01-12"
        }
      ]
    },
    {
      "id": "<COST_STORAGE>",
      "schedule": "monthly",
      "category": "rent",
      "name": "Storage room",
      "storeId": null,
      "productId": null,
      "productName": null,
      "walletId": "<WALLET_CASH>",
      "startsOn": "2027-01-02",
      "nextDueOn": "2027-02-02",
      "endsOn": null,
      "isEnded": false,
      "amount": 8000,
      "amounts": [
        {
          "amount": 8000,
          "validFrom": "2027-01-02"
        }
      ]
    },
    {
      "id": "265049919281168384",
      "schedule": "once",
      "category": "photo-shoot",
      "name": "Photos of the scarf",
      "storeId": "<STORE_DEMO>",
      "productId": "52",
      "productName": "Synthetic scarf",
      "walletId": null,
      "startsOn": "2027-01-02",
      "nextDueOn": null,
      "endsOn": null,
      "isEnded": true,
      "amount": 300,
      "amounts": [
        {
          "amount": 300,
          "validFrom": "2027-01-02"
        }
      ]
    },
    {
      "id": "265049866210639872",
      "schedule": "once",
      "category": "photo-shoot",
      "name": "Photos of the new shoes",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "productName": "Synthetic sandals",
      "walletId": null,
      "startsOn": "2027-01-02",
      "nextDueOn": null,
      "endsOn": null,
      "isEnded": true,
      "amount": 12000,
      "amounts": [
        {
          "amount": 12000,
          "validFrom": "2027-01-02"
        }
      ]
    },
    {
      "id": "265049865078177792",
      "schedule": "per-order",
      "category": "packaging",
      "name": "Tape and labels",
      "storeId": null,
      "productId": null,
      "productName": null,
      "walletId": null,
      "startsOn": "2027-01-02",
      "nextDueOn": null,
      "endsOn": null,
      "isEnded": false,
      "amount": 25,
      "amounts": [
        {
          "amount": 25,
          "validFrom": "2027-01-02"
        }
      ]
    },
    {
      "id": "265049864709079040",
      "schedule": "monthly",
      "category": "rent",
      "name": "Shop rent",
      "storeId": null,
      "productId": null,
      "productName": null,
      "walletId": "<WALLET_CASH>",
      "startsOn": "2026-11-01",
      "nextDueOn": "2027-02-01",
      "endsOn": null,
      "isEnded": false,
      "amount": 22000,
      "amounts": [
        {
          "amount": 22000,
          "validFrom": "2027-02-01"
        },
        {
          "amount": 20000,
          "validFrom": "2026-11-01"
        }
      ]
    }
  ],
  "nextCursor": null
}
```

### Only those a wallet could pay and none does

```http
GET http://127.0.0.1:23100/expenses?wallet=none
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3ef-9ZKGoNv/hR2pNME/EBYJ7VO4FAU"
date: Sat, 02 Jan 2027 09:39:24 GMT

{
  "rows": [
    {
      "id": "265049866541989888",
      "schedule": "monthly",
      "category": "other",
      "name": "Studio insurance",
      "storeId": null,
      "productId": null,
      "productName": null,
      "walletId": null,
      "startsOn": "2027-01-12",
      "nextDueOn": "2027-01-12",
      "endsOn": null,
      "isEnded": false,
      "amount": 3000,
      "amounts": [
        {
          "amount": 3000,
          "validFrom": "2027-01-12"
        }
      ]
    },
    {
      "id": "265049919281168384",
      "schedule": "once",
      "category": "photo-shoot",
      "name": "Photos of the scarf",
      "storeId": "<STORE_DEMO>",
      "productId": "52",
      "productName": "Synthetic scarf",
      "walletId": null,
      "startsOn": "2027-01-02",
      "nextDueOn": null,
      "endsOn": null,
      "isEnded": true,
      "amount": 300,
      "amounts": [
        {
          "amount": 300,
          "validFrom": "2027-01-02"
        }
      ]
    },
    {
      "id": "265049866210639872",
      "schedule": "once",
      "category": "photo-shoot",
      "name": "Photos of the new shoes",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "productName": "Synthetic sandals",
      "walletId": null,
      "startsOn": "2027-01-02",
      "nextDueOn": null,
      "endsOn": null,
      "isEnded": true,
      "amount": 12000,
      "amounts": [
        {
          "amount": 12000,
          "validFrom": "2027-01-02"
        }
      ]
    }
  ],
  "nextCursor": null
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/expenses
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"73-nCxl51ev6SF+qSURU8RTX12Qhbg"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:28.703Z",
  "path": "/expenses"
}
```

