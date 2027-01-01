# PUT /orders/returns/:id/arrived-first

A refused and a paid shirt were expected back and one arrived. It counts as the refused one until staff say otherwise. Needs `orders.returns.process`.

### Before: counted as the refused one, the paid one is awaited

```http
GET http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"292-y9Suf4sZbPZX8KUX5XfRLMFpv78"
date: Fri, 01 Jan 2027 18:20:15 GMT

{
  "id": "<SHORT_RETURN>",
  "codOrderId": "<ORDER_SHORT>",
  "storeId": "<STORE_DEMO>",
  "kind": "after-delivery",
  "openedAt": "2027-01-01T18:20:14.899Z",
  "processedAt": "2027-01-01T18:20:14.962Z",
  "trackingNumber": "XT-264819188462256133",
  "cancellable": false,
  "carrier": {
    "name": "Test courier",
    "system": "test-exchange"
  },
  "orderNumber": "#00000005",
  "customerName": "Yacine Haddad",
  "phoneE164": "+213555060104",
  "wilayaCode": "16",
  "items": [
    {
      "productId": "49",
      "variantId": "77",
      "label": "Synthetic wool shirt",
      "packs": [],
      "quantity": 2
    }
  ],
  "result": [
    {
      "productId": "49",
      "variantId": "77",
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
PUT http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "77",
  "first": "both"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-DCnZplQqhpEDnioxmyL9NoSIU0I"
date: Fri, 01 Jan 2027 18:20:15 GMT

{
  "statusCode": 422,
  "code": "returns.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A product that is not in this return: 409

```http
PUT http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "83",
  "first": "paid"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"8a-AiYG6coJSFDVuyohySxgtG5wxck"
date: Fri, 01 Jan 2027 18:20:15 GMT

{
  "statusCode": 409,
  "code": "returns.nothing-to-choose",
  "message": "There is nothing to choose for this product any more. Reload the return."
}
```

### Another business: 404

```http
PUT http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "77",
  "first": "paid"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"54-zwEvJMksoD+ocNWONFcjpIsqS8M"
date: Fri, 01 Jan 2027 18:20:15 GMT

{
  "statusCode": 404,
  "code": "returns.not-found",
  "message": "Order or return not found."
}
```

### A member without the key: 403

```http
PUT http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "77",
  "first": "paid"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9a-gOcyVBTaNgJ6pD36gFWl1/9La3M"
date: Fri, 01 Jan 2027 18:20:16 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T18:20:16.239Z",
  "path": "/orders/returns/<SHORT_RETURN>/arrived-first"
}
```

### The paid one arrived

```http
PUT http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "77",
  "first": "paid"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b-zYFFod/L1C7htsbT56TxoP3GrN8"
date: Fri, 01 Jan 2027 18:20:16 GMT

{
  "id": "<SHORT_RETURN>",
  "variantId": "77",
  "first": "paid"
}
```

### The same request again: the same answer

```http
PUT http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "77",
  "first": "paid"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b-zYFFod/L1C7htsbT56TxoP3GrN8"
date: Fri, 01 Jan 2027 18:20:16 GMT

{
  "id": "<SHORT_RETURN>",
  "variantId": "77",
  "first": "paid"
}
```

### After: the paid one is back, the refused one is awaited

```http
GET http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2b7-Hnoa+OAOVihI7eq9j+z4GmZckW8"
date: Fri, 01 Jan 2027 18:20:16 GMT

{
  "id": "<SHORT_RETURN>",
  "codOrderId": "<ORDER_SHORT>",
  "storeId": "<STORE_DEMO>",
  "kind": "after-delivery",
  "openedAt": "2027-01-01T18:20:14.899Z",
  "processedAt": "2027-01-01T18:20:14.962Z",
  "trackingNumber": "XT-264819188462256133",
  "cancellable": false,
  "carrier": {
    "name": "Test courier",
    "system": "test-exchange"
  },
  "orderNumber": "#00000005",
  "customerName": "Yacine Haddad",
  "phoneE164": "+213555060104",
  "wilayaCode": "16",
  "items": [
    {
      "productId": "49",
      "variantId": "77",
      "label": "Synthetic wool shirt",
      "packs": [],
      "quantity": 2
    }
  ],
  "result": [
    {
      "productId": "49",
      "variantId": "77",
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
PUT http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "77",
  "first": "refused"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3e-16IJrbnI6WKHUfW5qUHFH1+oEVc"
date: Fri, 01 Jan 2027 18:20:16 GMT

{
  "id": "<SHORT_RETURN>",
  "variantId": "77",
  "first": "refused"
}
```

