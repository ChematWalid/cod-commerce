# POST /finance/cashout/delivery/:collectionId/undo

Takes a collection back. Needs `finance.collections.undo` and `finance.carrier-cash.view`.

### Taken back: its orders wait for their money again

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/<COLLECTION_UNDONE>/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "note": "The courier brought it back",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"279-9hdQE/w9YCOikSA2KP2gCr0/l9M"
date: Sat, 02 Jan 2027 07:55:40 GMT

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
  "differenceCategory": "delivery-fees",
  "isOverdrawn": false
}
```

### Taken back again: 409

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/<COLLECTION_UNDONE>/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "note": "Again",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"6d-1EJfIr4tYjA0INyyASY1KAkOqFE"
date: Sat, 02 Jan 2027 07:55:40 GMT

{
  "statusCode": 409,
  "code": "finance.collection-already-undone",
  "message": "This collection was already undone."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/<COLLECTION_UNDONE>/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "note": "The courier brought it back",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9b-Xtdew6Ibt1at9FXlE1tUTNfJCfk"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.322Z",
  "path": "/finance/cashout/delivery/<COLLECTION_UNDONE>/undo"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/cashout/delivery/<COLLECTION_UNDONE>/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "note": "The courier brought it back",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"63-H1Gai8N+Wa8RV61Q+dHbfma1dec"
date: Sat, 02 Jan 2027 07:55:46 GMT

{
  "statusCode": 404,
  "code": "finance.collection-not-found",
  "message": "This collection was not found."
}
```

