# POST /orders/:id/acceptance/undo

The buyer took everything after all, or paid nothing. Needs `orders.acceptance.correct` and a reason.

### It was corrected since this member opened the form: 409

```http
POST http://127.0.0.1:23100/orders/<ORDER_UNDONE>/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "<FIRST_VERSION>",
  "reason": "The courier was wrong"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"87-IBQncN9z55K9U6Xcey4mhRfgOso"
date: Fri, 01 Jan 2027 18:55:09 GMT

{
  "statusCode": 409,
  "code": "returns.acceptance-changed",
  "message": "Someone changed this order in the meantime. Reload it and try again."
}
```

### Without a reason: 422

```http
POST http://127.0.0.1:23100/orders/<ORDER_UNDONE>/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "<SECOND_VERSION>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-DCnZplQqhpEDnioxmyL9NoSIU0I"
date: Fri, 01 Jan 2027 18:55:09 GMT

{
  "statusCode": 422,
  "code": "returns.invalid-input",
  "message": "Some of the details are not valid."
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/orders/<ORDER_UNDONE>/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "<SECOND_VERSION>",
  "reason": "The courier was wrong"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"54-zwEvJMksoD+ocNWONFcjpIsqS8M"
date: Fri, 01 Jan 2027 18:55:09 GMT

{
  "statusCode": 404,
  "code": "returns.not-found",
  "message": "Order or return not found."
}
```

### A member who may record but not correct: 403

```http
POST http://127.0.0.1:23100/orders/<ORDER_UNDONE>/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "<SECOND_VERSION>",
  "reason": "The courier was wrong"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"94-ojp+bby+h4i+cQkJvCWnM6I0NL8"
date: Fri, 01 Jan 2027 18:55:10 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T18:55:10.649Z",
  "path": "/orders/<ORDER_UNDONE>/acceptance/undo"
}
```

### Taken back: nothing stands

```http
POST http://127.0.0.1:23100/orders/<ORDER_UNDONE>/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "<SECOND_VERSION>",
  "reason": "The courier was wrong"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4b-5ZDKeaYRN1fiVpnK524zpThmiaM"
date: Fri, 01 Jan 2027 18:55:10 GMT

{
  "acceptanceId": null,
  "version": "<UNDONE_VERSION>",
  "refusedReturnId": null
}
```

### The same request again: the same answer

```http
POST http://127.0.0.1:23100/orders/<ORDER_UNDONE>/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "<SECOND_VERSION>",
  "reason": "The courier was wrong"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4b-5ZDKeaYRN1fiVpnK524zpThmiaM"
date: Fri, 01 Jan 2027 18:55:10 GMT

{
  "acceptanceId": null,
  "version": "<UNDONE_VERSION>",
  "refusedReturnId": null
}
```

### An exchange, taken back the same way

```http
POST http://127.0.0.1:23100/orders/<ORDER_SWAPPED>/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "264828823944560640",
  "reason": "The courier was wrong"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4b-3cONiaK+ZJZzXKXpRJz7e/CRfEE"
date: Fri, 01 Jan 2027 18:55:12 GMT

{
  "acceptanceId": null,
  "version": "264828825228017664",
  "refusedReturnId": null
}
```

