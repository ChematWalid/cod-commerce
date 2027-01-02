# GET /finance/settings

The return fee counted when an account names none. Needs `finance.carrier-cash.view`.

### Nobody set it: the default

```http
GET http://127.0.0.1:23100/finance/settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"11-dlIt4PMJWBlfOuWpDDVv5cOxITw"
date: Sat, 02 Jan 2027 07:54:49 GMT

{
  "returnFee": 200
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7b-Ne9HOaX7KBrGRkinm9AsaJbfF2Q"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.755Z",
  "path": "/finance/settings"
}
```

