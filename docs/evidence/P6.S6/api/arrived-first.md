# PUT /orders/returns/:id/arrived-first

A refused and a paid shirt were expected back and one arrived. It counts as the refused one until staff say otherwise. Needs `orders.returns.process`.

### Before: counted as the refused one, the paid one is awaited

```http
GET http://127.0.0.1:23100/orders/returns/264782257980444672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"292-tYzRPLqoWru1ROBSGOHpNczPiVI"
date: Fri, 01 Jan 2027 15:50:09 GMT

{
  "id": "264782257980444672",
  "codOrderId": "264781433652908032",
  "storeId": "264781368771223552",
  "kind": "after-delivery",
  "openedAt": "2027-01-01T15:50:09.719Z",
  "processedAt": "2027-01-01T15:50:09.762Z",
  "trackingNumber": "XT-264781457598189572",
  "cancellable": false,
  "carrier": {
    "name": "Test courier",
    "system": "test-exchange"
  },
  "orderNumber": "#00000004",
  "customerName": "Yacine Haddad",
  "phoneE164": "+213555060103",
  "wilayaCode": "16",
  "items": [
    {
      "productId": "48",
      "variantId": "76",
      "label": "Synthetic wool shirt",
      "packs": [],
      "quantity": 2
    }
  ],
  "result": [
    {
      "productId": "48",
      "variantId": "76",
      "restockQty": 1,
      "damagedQty": 0,
      "missingQty": 1,
      "short": {
        "countedAsRefused": 1,
        "paidAwaited": 1
      }
    }
  ]
}
```

### Neither paid nor refused: 422

```http
PUT http://127.0.0.1:23100/orders/returns/264782257980444672/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "76",
  "first": "both"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-DCnZplQqhpEDnioxmyL9NoSIU0I"
date: Fri, 01 Jan 2027 15:50:10 GMT

{
  "statusCode": 422,
  "code": "returns.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A product that is not in this return: 409

```http
PUT http://127.0.0.1:23100/orders/returns/264782257980444672/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "82",
  "first": "paid"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"8a-AiYG6coJSFDVuyohySxgtG5wxck"
date: Fri, 01 Jan 2027 15:50:10 GMT

{
  "statusCode": 409,
  "code": "returns.nothing-to-choose",
  "message": "There is nothing to choose for this product any more. Reload the return."
}
```

### Another business: 404

```http
PUT http://127.0.0.1:23100/orders/returns/264782257980444672/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "76",
  "first": "paid"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"54-zwEvJMksoD+ocNWONFcjpIsqS8M"
date: Fri, 01 Jan 2027 15:50:10 GMT

{
  "statusCode": 404,
  "code": "returns.not-found",
  "message": "Order or return not found."
}
```

### A member without the key: 403

```http
PUT http://127.0.0.1:23100/orders/returns/264782257980444672/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "76",
  "first": "paid"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9a-AtaUNdW39iMN0qXnIxjH+FU7RA0"
date: Fri, 01 Jan 2027 15:50:10 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T15:50:10.695Z",
  "path": "/orders/returns/264782257980444672/arrived-first"
}
```

### The paid one arrived

```http
PUT http://127.0.0.1:23100/orders/returns/264782257980444672/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "76",
  "first": "paid"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b-P2rZsP+r2Olbm/Z/Kc+o6rgu/A4"
date: Fri, 01 Jan 2027 15:50:10 GMT

{
  "id": "264782257980444672",
  "variantId": "76",
  "first": "paid"
}
```

### The same request again: the same answer

```http
PUT http://127.0.0.1:23100/orders/returns/264782257980444672/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "76",
  "first": "paid"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b-P2rZsP+r2Olbm/Z/Kc+o6rgu/A4"
date: Fri, 01 Jan 2027 15:50:10 GMT

{
  "id": "264782257980444672",
  "variantId": "76",
  "first": "paid"
}
```

### After: the paid one is back, the refused one is awaited

```http
GET http://127.0.0.1:23100/orders/returns/264782257980444672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2b7-UQciQUYhxz0Rrr2T2PJsi0BvKkE"
date: Fri, 01 Jan 2027 15:50:10 GMT

{
  "id": "264782257980444672",
  "codOrderId": "264781433652908032",
  "storeId": "264781368771223552",
  "kind": "after-delivery",
  "openedAt": "2027-01-01T15:50:09.719Z",
  "processedAt": "2027-01-01T15:50:09.762Z",
  "trackingNumber": "XT-264781457598189572",
  "cancellable": false,
  "carrier": {
    "name": "Test courier",
    "system": "test-exchange"
  },
  "orderNumber": "#00000004",
  "customerName": "Yacine Haddad",
  "phoneE164": "+213555060103",
  "wilayaCode": "16",
  "items": [
    {
      "productId": "48",
      "variantId": "76",
      "label": "Synthetic wool shirt",
      "packs": [],
      "quantity": 2
    }
  ],
  "result": [
    {
      "productId": "48",
      "variantId": "76",
      "restockQty": 1,
      "damagedQty": 0,
      "missingQty": 1,
      "paidFirst": {
        "paidArrived": 1,
        "paidAwaited": 0,
        "refusedArrived": 0,
        "refusedAwaited": 1
      }
    }
  ]
}
```

### Taken back: it is the refused one after all

```http
PUT http://127.0.0.1:23100/orders/returns/264782257980444672/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "76",
  "first": "refused"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3e-f9sk1GWO51U8qlqwJII5StPPHf0"
date: Fri, 01 Jan 2027 15:50:10 GMT

{
  "id": "264782257980444672",
  "variantId": "76",
  "first": "refused"
}
```

