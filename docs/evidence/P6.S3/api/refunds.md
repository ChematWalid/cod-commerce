# GET /finance/refunds

What is owed to buyers. Needs `finance.refunds.view`.

### To pay: for returned goods, and for an exchange

```http
GET http://127.0.0.1:23100/finance/refunds?state=owed
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"41e-yQ1Mfg5JPb0JqXmKfZrpHUwpqqY"
date: Sat, 02 Jan 2027 07:55:29 GMT

{
  "rows": [
    {
      "id": "<REFUND_OF_SWAPPED>",
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_SWAPPED>",
      "orderNumber": "#00000017",
      "returnId": null,
      "dueAt": "2027-01-02T07:55:15.046Z",
      "state": "owed",
      "proposed": 500,
      "amount": 500,
      "paid": 0,
      "left": 500,
      "heldElsewhere": 0,
      "leftForOrder": null,
      "toReview": false,
      "ceiling": null,
      "entries": [
        {
          "id": "265025132718723072",
          "kind": "proposal",
          "amount": 500,
          "occurredAt": "2027-01-02T07:55:15.569Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": null,
          "note": null
        }
      ]
    },
    {
      "id": "<REFUND_OF_BACK>",
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_BACK>",
      "orderNumber": "#00000006",
      "returnId": "<RETURN_OF_BACK>",
      "dueAt": "2027-01-02T07:55:19.420Z",
      "state": "owed",
      "proposed": 2000,
      "amount": 2000,
      "paid": 0,
      "left": 2000,
      "heldElsewhere": 0,
      "leftForOrder": null,
      "toReview": false,
      "ceiling": null,
      "entries": [
        {
          "id": "265025149210726400",
          "kind": "proposal",
          "amount": 2000,
          "occurredAt": "2027-01-02T07:55:19.501Z",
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
  "total": "2500",
  "members": {}
}
```

### Paid too much

```http
GET http://127.0.0.1:23100/finance/refunds?state=overpaid
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b3-aQUt1IhWzCkZOTByOrD6mhcUReY"
date: Sat, 02 Jan 2027 07:55:30 GMT

{
  "rows": [
    {
      "id": "<REFUND_OF_OVERPAID>",
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_OVERPAID>",
      "orderNumber": "#00000008",
      "returnId": "<RETURN_OF_OVERPAID>",
      "dueAt": "2027-01-02T07:55:24.835Z",
      "state": "overpaid",
      "proposed": 0,
      "amount": 0,
      "paid": 1000,
      "left": -1000,
      "heldElsewhere": 0,
      "leftForOrder": null,
      "toReview": false,
      "ceiling": null,
      "entries": [
        {
          "id": "265025171998380032",
          "kind": "proposal",
          "amount": 1000,
          "occurredAt": "2027-01-02T07:55:24.933Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": null,
          "note": null
        },
        {
          "id": "265025180982575104",
          "kind": "payment",
          "amount": 1000,
          "occurredAt": "2027-01-02T07:55:27.000Z",
          "walletId": "<WALLET_CASH>",
          "method": "cash",
          "correctsId": null,
          "actorId": "2",
          "note": null
        },
        {
          "id": "265025181641084928",
          "kind": "proposal",
          "amount": 0,
          "occurredAt": "2027-01-02T07:55:27.233Z",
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
  "total": "-1000",
  "members": {
    "2": "Demo Owner"
  }
}
```

### To review: lowered by staff before the amount changed

```http
GET http://127.0.0.1:23100/finance/refunds?state=to-review
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3df-JXpG61SpzEqVmaM3Ccq+WLGiuGI"
date: Sat, 02 Jan 2027 07:55:30 GMT

{
  "rows": [
    {
      "id": "<REFUND_OF_REVIEWED>",
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_REVIEWED>",
      "orderNumber": "#00000009",
      "returnId": "<RETURN_OF_REVIEWED>",
      "dueAt": "2027-01-02T07:55:27.358Z",
      "state": "settled",
      "proposed": 0,
      "amount": 0,
      "paid": 0,
      "left": 0,
      "heldElsewhere": 0,
      "leftForOrder": null,
      "toReview": true,
      "ceiling": {
        "amount": 600,
        "actorId": "2",
        "setAt": "2027-01-02T07:55:29.583Z"
      },
      "entries": [
        {
          "id": "265025182521888768",
          "kind": "proposal",
          "amount": 1000,
          "occurredAt": "2027-01-02T07:55:27.442Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": null,
          "note": null
        },
        {
          "id": "265025191497695232",
          "kind": "amount",
          "amount": 600,
          "occurredAt": "2027-01-02T07:55:29.583Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": "2",
          "note": "Agreed on the phone"
        },
        {
          "id": "265025192143622144",
          "kind": "proposal",
          "amount": 0,
          "occurredAt": "2027-01-02T07:55:29.736Z",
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
  "total": null,
  "members": {
    "2": "Demo Owner"
  }
}
```

### A state that does not exist: 422

```http
GET http://127.0.0.1:23100/finance/refunds?state=lost
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-aKedbPoEayFUoaMKImB5UZBEqW8"
date: Sat, 02 Jan 2027 07:55:30 GMT

{
  "statusCode": 422,
  "code": "finance.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A second return of an order whose first refund was paid too much: nothing more to pay

```http
GET http://127.0.0.1:23100/finance/refunds?state=settled
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6c1-hGM3SoHx3DWaEejws65BEgWemkI"
date: Sat, 02 Jan 2027 07:55:32 GMT

{
  "rows": [
    {
      "id": "<REFUND_OF_REFUNDED>",
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_REFUNDED>",
      "orderNumber": "#00000007",
      "returnId": "<RETURN_OF_REFUNDED>",
      "dueAt": "2027-01-02T07:55:21.746Z",
      "state": "settled",
      "proposed": 2000,
      "amount": 1000,
      "paid": 1000,
      "left": 0,
      "heldElsewhere": 0,
      "leftForOrder": null,
      "toReview": false,
      "ceiling": {
        "amount": 1000,
        "actorId": "2",
        "setAt": "2027-01-02T07:55:24.610Z"
      },
      "entries": [
        {
          "id": "265025158945705984",
          "kind": "proposal",
          "amount": 2000,
          "occurredAt": "2027-01-02T07:55:21.822Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": null,
          "note": null
        },
        {
          "id": "<REFUND_PAYMENT>",
          "kind": "payment",
          "amount": 1500,
          "occurredAt": "2027-01-02T07:55:23.000Z",
          "walletId": "<WALLET_CASH>",
          "method": "cash",
          "correctsId": null,
          "actorId": "2",
          "note": null
        },
        {
          "id": "265025169330798592",
          "kind": "correction",
          "amount": 500,
          "occurredAt": "2027-01-02T07:55:23.000Z",
          "walletId": null,
          "method": null,
          "correctsId": "<REFUND_PAYMENT>",
          "actorId": "2",
          "note": "Counted twice"
        },
        {
          "id": "265025170639421440",
          "kind": "amount",
          "amount": 1000,
          "occurredAt": "2027-01-02T07:55:24.610Z",
          "walletId": null,
          "method": null,
          "correctsId": null,
          "actorId": "2",
          "note": "A shirt was worn"
        }
      ]
    },
    {
      "id": "<REFUND_OF_OVERPAID>",
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_OVERPAID>",
      "orderNumber": "#00000008",
      "returnId": "<RETURN_OF_OVERPAID>",
      "dueAt": "2027-01-02T07:55:30.381Z",
      "state": "settled",
      "proposed": 1000,
      "amount": 1000,
      "paid": 0,
      "left": 0,
      "heldElsewhere": 1000,
      "leftForOrder": 0,
      "toReview": false,
      "ceiling": null,
      "entries": [
        {
          "id": "265025195163521024",
          "kind": "proposal",
          "amount": 1000,
          "occurredAt": "2027-01-02T07:55:30.457Z",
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
  "total": "0",
  "members": {
    "2": "Demo Owner"
  }
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/refunds
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7a-qnrTdswPTaEotzePYPLUsmgwn4U"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.875Z",
  "path": "/finance/refunds"
}
```

