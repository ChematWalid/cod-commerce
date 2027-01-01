# POST /orders/:id/acceptance/undo

The buyer took everything after all, or paid nothing. Needs `orders.acceptance.correct` and a reason.

### It was corrected since this member opened the form: 409

```http
POST http://127.0.0.1:23100/orders/264781426086383616/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "264782246689378304",
  "reason": "The courier was wrong"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"87-IBQncN9z55K9U6Xcey4mhRfgOso"
date: Fri, 01 Jan 2027 15:50:07 GMT

{
  "statusCode": 409,
  "code": "returns.acceptance-changed",
  "message": "Someone changed this order in the meantime. Reload it and try again."
}
```

### Without a reason: 422

```http
POST http://127.0.0.1:23100/orders/264781426086383616/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "264782247515656193"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-DCnZplQqhpEDnioxmyL9NoSIU0I"
date: Fri, 01 Jan 2027 15:50:07 GMT

{
  "statusCode": 422,
  "code": "returns.invalid-input",
  "message": "Some of the details are not valid."
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/orders/264781426086383616/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "264782247515656193",
  "reason": "The courier was wrong"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"54-zwEvJMksoD+ocNWONFcjpIsqS8M"
date: Fri, 01 Jan 2027 15:50:07 GMT

{
  "statusCode": 404,
  "code": "returns.not-found",
  "message": "Order or return not found."
}
```

### A member who may record but not correct: 403

```http
POST http://127.0.0.1:23100/orders/264781426086383616/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "264782247515656193",
  "reason": "The courier was wrong"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"94-XuUWO+ZzxuORc1KkuDnFIRh3K3I"
date: Fri, 01 Jan 2027 15:50:08 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T15:50:08.099Z",
  "path": "/orders/264781426086383616/acceptance/undo"
}
```

### Taken back: nothing stands

```http
POST http://127.0.0.1:23100/orders/264781426086383616/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "264782247515656193",
  "reason": "The courier was wrong"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4b-FE1C4tbWX4qPvknlQwuYhxUrc+k"
date: Fri, 01 Jan 2027 15:50:08 GMT

{
  "acceptanceId": null,
  "version": "264782251366027264",
  "refusedReturnId": null
}
```

### The same request again: the same answer

```http
POST http://127.0.0.1:23100/orders/264781426086383616/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "264782247515656193",
  "reason": "The courier was wrong"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4b-FE1C4tbWX4qPvknlQwuYhxUrc+k"
date: Fri, 01 Jan 2027 15:50:08 GMT

{
  "acceptanceId": null,
  "version": "264782251366027264",
  "refusedReturnId": null
}
```

### An exchange, taken back the same way

```http
POST http://127.0.0.1:23100/orders/264781476459974656/acceptance/undo
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "seen": "264782254926991360",
  "reason": "The courier was wrong"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4b-RQODA2v59oiT190wRn3M1NFW5D0"
date: Fri, 01 Jan 2027 15:50:09 GMT

{
  "acceptanceId": null,
  "version": "264782255832961024",
  "refusedReturnId": null
}
```

