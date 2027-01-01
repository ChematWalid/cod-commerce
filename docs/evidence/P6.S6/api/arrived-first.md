# PUT /orders/returns/:id/arrived-first

A refused and a paid shirt were expected back and one arrived. It counts as the refused one until staff say otherwise. Needs `orders.returns.process`.

### Before: counted as the refused one, the paid one is awaited

```http
GET http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"292-XDhu99IK/ohppWo8oNdzdqWgoqk"
date: Tue, 29 Dec 2026 11:00:10 GMT

{
  "id": "<SHORT_RETURN>",
  "codOrderId": "<ORDER_SHORT>",
  "storeId": "<STORE_DEMO>",
  "kind": "after-delivery",
  "openedAt": "2026-12-29T11:00:10.117Z",
  "processedAt": "2026-12-29T11:00:10.160Z",
  "trackingNumber": "XT-263621739374710788",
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
PUT http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>/arrived-first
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
date: Tue, 29 Dec 2026 11:00:10 GMT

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
  "variantId": "81",
  "first": "paid"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"8a-AiYG6coJSFDVuyohySxgtG5wxck"
date: Tue, 29 Dec 2026 11:00:10 GMT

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
  "variantId": "76",
  "first": "paid"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"54-zwEvJMksoD+ocNWONFcjpIsqS8M"
date: Tue, 29 Dec 2026 11:00:10 GMT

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
  "variantId": "76",
  "first": "paid"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9a-dG05FFIj2q9tpRzSUOdX54e3xHI"
date: Tue, 29 Dec 2026 11:00:11 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:00:11.238Z",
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
  "variantId": "76",
  "first": "paid"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b-w67OZfHqBXvswZ1VJrSFZ2ZmIGY"
date: Tue, 29 Dec 2026 11:00:11 GMT

{
  "id": "<SHORT_RETURN>",
  "variantId": "76",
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
  "variantId": "76",
  "first": "paid"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b-w67OZfHqBXvswZ1VJrSFZ2ZmIGY"
date: Tue, 29 Dec 2026 11:00:11 GMT

{
  "id": "<SHORT_RETURN>",
  "variantId": "76",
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
etag: W/"2b7-cLmXZKJTNz8JBukEWG3/8o9bozw"
date: Tue, 29 Dec 2026 11:00:11 GMT

{
  "id": "<SHORT_RETURN>",
  "codOrderId": "<ORDER_SHORT>",
  "storeId": "<STORE_DEMO>",
  "kind": "after-delivery",
  "openedAt": "2026-12-29T11:00:10.117Z",
  "processedAt": "2026-12-29T11:00:10.160Z",
  "trackingNumber": "XT-263621739374710788",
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
PUT http://127.0.0.1:23100/orders/returns/<SHORT_RETURN>/arrived-first
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "variantId": "76",
  "first": "refused"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3e-x+yZ56PuxTSXnNYyB7TAwbviMRU"
date: Tue, 29 Dec 2026 11:00:11 GMT

{
  "id": "<SHORT_RETURN>",
  "variantId": "76",
  "first": "refused"
}
```

