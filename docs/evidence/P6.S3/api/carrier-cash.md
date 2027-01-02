# GET /finance/cashout/delivery/summary

What each delivery company holds and is owed. Needs `finance.carrier-cash.view`.

### Two delivery companies hold cash

```http
GET http://127.0.0.1:23100/finance/cashout/delivery/summary
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2ca-PvXb6/jz0O5yR2PSyljuv+O8Tic"
date: Sat, 02 Jan 2027 07:55:38 GMT

{
  "carriers": [
    {
      "carrierAccountId": "<COURIER>",
      "name": "Test courier",
      "isDeleted": false,
      "held": "40000",
      "orderCount": 12,
      "heldKey": "<HELD_KEY>",
      "openCharges": "2430",
      "oldestAt": "2026-12-31T07:55:10.065Z",
      "disputed": {
        "amount": "0",
        "orderCount": 0
      },
      "balance": "37570",
      "paidToday": "0",
      "lastCollection": null
    },
    {
      "carrierAccountId": "<COURIER_OPENED>",
      "name": "Coastal courier",
      "isDeleted": false,
      "held": "3500",
      "orderCount": 1,
      "heldKey": "<HELD_KEY>",
      "openCharges": "0",
      "oldestAt": "2026-12-31T07:55:18.908Z",
      "disputed": {
        "amount": "0",
        "orderCount": 0
      },
      "balance": "3500",
      "paidToday": "0",
      "lastCollection": null
    }
  ]
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/cashout/delivery/summary
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8b-iuwXzm68jp8v8MTMZdTdbZ8QFn4"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.147Z",
  "path": "/finance/cashout/delivery/summary"
}
```

