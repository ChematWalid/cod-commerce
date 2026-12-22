# DELETE /delivery/carriers/:id

Removes the account and its credentials; 409 while orders are being dispatched with it.

### Delete the spare account: 204

```http
DELETE http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_SPARE>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 204 No Content

```

### Another business's account: 404

```http
DELETE http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_SECOND>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-FXMoe3fwF5/d/WVbWTTM9NHOD38"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_SECOND>"
}
```

