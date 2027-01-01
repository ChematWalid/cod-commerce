# POST /orders/:id/acceptance-quote

What the kept units and the delivery come to. Writes nothing. Needs the same keys as the form.

### Another business: 404

```http
POST http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance-quote
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 2
    }
  ]
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"54-zwEvJMksoD+ocNWONFcjpIsqS8M"
date: Fri, 01 Jan 2027 18:55:04 GMT

{
  "statusCode": 404,
  "code": "returns.not-found",
  "message": "Order or return not found."
}
```

### A member without either key: 403

```http
POST http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance-quote
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 2
    }
  ]
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"95-ZTHhuX5mdEpp68Mt2ObG6IYPD6Y"
date: Fri, 01 Jan 2027 18:55:05 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T18:55:05.281Z",
  "path": "/orders/<ORDER_KEPT>/acceptance-quote"
}
```

### Two of three shirts kept: 2 500 with the delivery

```http
POST http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance-quote
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 2
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"29-bSzYHSJ/66c9H7Yfs4RusSB0e5s"
date: Fri, 01 Jan 2027 18:55:05 GMT

{
  "expected": 2500,
  "collect": 2500,
  "owed": 0
}
```

### Everything kept is no partial acceptance: 422

```http
POST http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance-quote
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "quantity": 3
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"82-2a6HUa6I4ip3trfYwdWc6UG8PsY"
date: Fri, 01 Jan 2027 18:55:05 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-everything",
  "message": "If the buyer kept everything, the cash is the order's total."
}
```

### An exchange worth 2 000 of returned goods, one of two caps kept: nothing to collect, 500 to give back

```http
POST http://127.0.0.1:23100/orders/<ORDER_SWAPPED>/acceptance-quote
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264827837926604800",
      "componentId": null,
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"28-WhHpRDH9ftHtxjWqUI9isJFnkqE"
date: Fri, 01 Jan 2027 18:55:05 GMT

{
  "expected": 1500,
  "collect": 0,
  "owed": 500
}
```

