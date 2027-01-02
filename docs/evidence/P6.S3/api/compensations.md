# GET /finance/compensations

What delivery companies owe for lost parcels. Needs `finance.carrier-cash.view`.

### Still expected

```http
GET http://127.0.0.1:23100/finance/compensations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"315-ZsMYzjc037kSclE1uI/7HyLLmE4"
date: Sat, 02 Jan 2027 07:55:36 GMT

{
  "rows": [
    {
      "id": "<COMPENSATION_LOST_EXPECTED>",
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_LOST_EXPECTED>",
      "orderNumber": "#00000013",
      "parcelId": "<PARCEL_LOST_EXPECTED>",
      "carrierAccountId": "<COURIER>",
      "lostAt": "2027-01-02T07:55:11.365Z",
      "state": "owed",
      "isReversed": false,
      "amount": 3000,
      "received": 0,
      "givenBack": 0,
      "kept": 0,
      "left": 3000,
      "goodsCost": 2700,
      "entries": [
        {
          "id": "265025205921906688",
          "kind": "amount",
          "amount": 3500,
          "occurredAt": "2027-01-02T07:55:33.022Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": "2",
          "note": null
        },
        {
          "id": "265025207201169408",
          "kind": "amount",
          "amount": 3000,
          "occurredAt": "2027-01-02T07:55:33.327Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": "2",
          "note": "The contract says 3 000"
        }
      ]
    }
  ],
  "nextCursor": null,
  "total": "3000",
  "members": {
    "2": "Demo Owner"
  }
}
```

### Found again after it was paid for

```http
GET http://127.0.0.1:23100/finance/compensations?state=to-answer
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3c9-iozwvkDNknG2i66NdnVXYxYxGTg"
date: Sat, 02 Jan 2027 07:55:36 GMT

{
  "rows": [
    {
      "id": "<COMPENSATION_LOST_FOUND>",
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_LOST_FOUND>",
      "orderNumber": "#00000015",
      "parcelId": "<PARCEL_LOST_FOUND>",
      "carrierAccountId": "<COURIER>",
      "lostAt": "2027-01-02T07:55:11.697Z",
      "state": "to-answer",
      "isReversed": true,
      "amount": 3000,
      "received": 3000,
      "givenBack": 0,
      "kept": 0,
      "left": 3000,
      "goodsCost": null,
      "entries": [
        {
          "id": "265025208727896064",
          "kind": "amount",
          "amount": 3000,
          "occurredAt": "2027-01-02T07:55:33.691Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": "2",
          "note": null
        },
        {
          "id": "265025208937611264",
          "kind": "payment",
          "amount": 3000,
          "occurredAt": "2027-01-02T07:55:33.000Z",
          "walletId": "<WALLET_CASH>",
          "method": "cash",
          "correctsId": null,
          "actorId": "2",
          "note": null
        },
        {
          "id": "265025212083343360",
          "kind": "reversed",
          "amount": null,
          "occurredAt": "2027-01-02T07:55:33.959Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": null,
          "note": null
        }
      ]
    }
  ],
  "nextCursor": null,
  "total": "3000",
  "members": {
    "2": "Demo Owner"
  }
}
```

### One parcel, whatever its state

```http
GET http://127.0.0.1:23100/finance/compensations?parcelId=<PARCEL_LOST_GIVEN_BACK>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"52c-MoPg1pIa1y6qgulKGHOaXRUQMo4"
date: Sat, 02 Jan 2027 07:55:36 GMT

{
  "rows": [
    {
      "id": "<COMPENSATION_LOST_GIVEN_BACK>",
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_LOST_GIVEN_BACK>",
      "orderNumber": "#00000016",
      "parcelId": "<PARCEL_LOST_GIVEN_BACK>",
      "carrierAccountId": "<COURIER>",
      "lostAt": "2027-01-02T07:55:11.858Z",
      "state": "settled",
      "isReversed": true,
      "amount": 3000,
      "received": 3000,
      "givenBack": 2000,
      "kept": 1000,
      "left": 0,
      "goodsCost": null,
      "entries": [
        {
          "id": "265025209138937856",
          "kind": "amount",
          "amount": 3000,
          "occurredAt": "2027-01-02T07:55:33.789Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": "2",
          "note": null
        },
        {
          "id": "265025209348653056",
          "kind": "payment",
          "amount": 3000,
          "occurredAt": "2027-01-02T07:55:33.000Z",
          "walletId": "<WALLET_CASH>",
          "method": "cash",
          "correctsId": null,
          "actorId": "2",
          "note": null
        },
        {
          "id": "265025220677472256",
          "kind": "reversed",
          "amount": null,
          "occurredAt": "2027-01-02T07:55:36.355Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": null,
          "note": null
        },
        {
          "id": "265025221138841600",
          "kind": "given-back",
          "amount": 2000,
          "occurredAt": "2027-01-02T07:55:36.000Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": "2",
          "note": null
        },
        {
          "id": "265025221591826432",
          "kind": "kept",
          "amount": 1000,
          "occurredAt": "2027-01-02T07:55:36.758Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": "2",
          "note": "For the delay"
        }
      ]
    }
  ],
  "nextCursor": null,
  "total": "0",
  "members": {
    "2": "Demo Owner"
  }
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/compensations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"80-W7zV7vASjRnJdFLSBKs3pjIHSB0"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.951Z",
  "path": "/finance/compensations"
}
```

