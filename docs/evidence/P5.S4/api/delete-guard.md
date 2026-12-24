# DELETE /delivery/carriers/:id while a pricing option names it (issue 622)

Refused until no pricing option names the account.

### A pricing option names it: 409, nothing removed

```http
DELETE http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_OK>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"fb-oBoVwPQuMF+rTFQu503bY486Yhs"

{
  "statusCode": 409,
  "code": "carriers.account-busy",
  "message": "Orders are being dispatched with this account, or a pricing option uses it. Wait for the orders, or change the pricing option, then try again.",
  "path": "/delivery/carriers/<ACCOUNT_OK>"
}
```

### Another business: 404

```http
DELETE http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_OK>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-rKGRCrZiaoC8xFKvWBqJrEafbVg"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_OK>"
}
```

### An account no option names: 204

```http
DELETE http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_COURIER>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 204 No Content

```

