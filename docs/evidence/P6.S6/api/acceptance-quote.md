# POST /orders/:id/acceptance-quote

What the kept units and the delivery come to. Writes nothing. Needs the same keys as the form.

### Another business: 404

```http
POST http://127.0.0.1:23100/orders/264781422374424576/acceptance-quote
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
      "componentId": null,
      "quantity": 2
    }
  ]
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"54-zwEvJMksoD+ocNWONFcjpIsqS8M"
date: Fri, 01 Jan 2027 15:50:03 GMT

{
  "statusCode": 404,
  "code": "returns.not-found",
  "message": "Order or return not found."
}
```

### A member without either key: 403

```http
POST http://127.0.0.1:23100/orders/264781422374424576/acceptance-quote
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
      "componentId": null,
      "quantity": 2
    }
  ]
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"95-c/TV34TiZNMyuDlWupEvuSTDQuw"
date: Fri, 01 Jan 2027 15:50:04 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T15:50:04.303Z",
  "path": "/orders/264781422374424576/acceptance-quote"
}
```

### Two of three shirts kept: 2 500 with the delivery

```http
POST http://127.0.0.1:23100/orders/264781422374424576/acceptance-quote
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
      "componentId": null,
      "quantity": 2
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"29-bSzYHSJ/66c9H7Yfs4RusSB0e5s"
date: Fri, 01 Jan 2027 15:50:04 GMT

{
  "expected": 2500,
  "collect": 2500,
  "owed": 0
}
```

### Everything kept is no partial acceptance: 422

```http
POST http://127.0.0.1:23100/orders/264781422374424576/acceptance-quote
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781421334237184",
      "componentId": null,
      "quantity": 3
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"7f-PbUkgmQQ5ReULzgYUyGebyVVgz8"
date: Fri, 01 Jan 2027 15:50:04 GMT

{
  "statusCode": 422,
  "code": "returns.acceptance-everything",
  "message": "The buyer kept everything, so there is nothing to record."
}
```

### An exchange worth 2 000 of returned goods, one of two caps kept: nothing to collect, 500 to give back

```http
POST http://127.0.0.1:23100/orders/264781476459974656/acceptance-quote
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kept": [
    {
      "itemId": "264781475721777152",
      "componentId": null,
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"28-WhHpRDH9ftHtxjWqUI9isJFnkqE"
date: Fri, 01 Jan 2027 15:50:04 GMT

{
  "expected": 1500,
  "collect": 0,
  "owed": 500
}
```

