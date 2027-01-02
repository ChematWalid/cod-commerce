# GET /finance/cashout/delivery/payouts

The collections recorded. Needs `finance.carrier-cash.view`.

### One undone, one that stands, and an opening balance

```http
GET http://127.0.0.1:23100/finance/cashout/delivery/payouts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6f4-T9wiSd3am0i3u7x/mkG+xzBXoSk"
date: Sat, 02 Jan 2027 07:55:40 GMT

{
  "rows": [
    {
      "id": "<COLLECTION_OPENING>",
      "carrierAccountId": "<COURIER_OPENED>",
      "walletId": null,
      "coveredAmount": 3500,
      "charges": 0,
      "expectedAmount": 3500,
      "receivedAmount": 3500,
      "difference": 0,
      "orderCount": 1,
      "startDate": "2026-12-31T07:55:18.908Z",
      "endDate": "2026-12-31T07:55:18.908Z",
      "isOpeningBalance": true,
      "note": "Paid out before we used the app",
      "actorId": "2",
      "occurredAt": "2027-01-02T07:55:40.737Z",
      "createdAt": "2027-01-02T07:55:40.737Z",
      "undoneAt": null,
      "undoneById": null,
      "undoNote": null,
      "differences": [],
      "differenceCategory": null
    },
    {
      "id": "<COLLECTION_UNDONE>",
      "carrierAccountId": "<COURIER>",
      "walletId": "<WALLET_CASH>",
      "coveredAmount": 29500,
      "charges": 1000,
      "expectedAmount": 28500,
      "receivedAmount": 28000,
      "difference": -500,
      "orderCount": 9,
      "startDate": "2027-01-02T07:55:09.219Z",
      "endDate": "2027-01-02T07:55:36.355Z",
      "isOpeningBalance": false,
      "note": null,
      "actorId": "2",
      "occurredAt": "2027-01-02T07:55:39.787Z",
      "createdAt": "2027-01-02T07:55:39.787Z",
      "undoneAt": "2027-01-02T07:55:40.092Z",
      "undoneById": "2",
      "undoNote": "The courier brought it back",
      "differences": [
        {
          "category": "delivery-fees",
          "amount": -500
        }
      ],
      "differenceCategory": "delivery-fees"
    },
    {
      "id": "<COLLECTION>",
      "carrierAccountId": "<COURIER>",
      "walletId": "<WALLET_CASH>",
      "coveredAmount": 29500,
      "charges": 1000,
      "expectedAmount": 28500,
      "receivedAmount": 28000,
      "difference": -500,
      "orderCount": 9,
      "startDate": "2027-01-02T07:55:09.219Z",
      "endDate": "2027-01-02T07:55:36.355Z",
      "isOpeningBalance": false,
      "note": "The courier kept its fees",
      "actorId": "2",
      "occurredAt": "2027-01-01T09:00:00.000Z",
      "createdAt": "2027-01-02T07:55:40.453Z",
      "undoneAt": null,
      "undoneById": null,
      "undoNote": null,
      "differences": [
        {
          "category": "delivery-fees",
          "amount": -500
        }
      ],
      "differenceCategory": "delivery-fees"
    }
  ],
  "nextCursor": null,
  "members": {
    "2": "Demo Owner"
  }
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/cashout/delivery/payouts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8b-hw5zqSOb5stjeLqUqWSGislAgfI"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.400Z",
  "path": "/finance/cashout/delivery/payouts"
}
```

