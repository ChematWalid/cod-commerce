# POST /inventory/untrack/:id

Stops counting an item. Needs `inventory.stock.stop-counting`. No body and no Idempotency-Key.

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/untrack/263327327012786176
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8f-OxsIWDYGaPKtylT3o2r5EvDHX/Y"
date: Mon, 28 Dec 2026 15:28:50 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T15:28:50.157Z",
  "path": "/inventory/untrack/263327327012786176"
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/untrack/263327345316728832
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Mon, 28 Dec 2026 15:28:51 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### Stop counting: 204

```http
POST http://127.0.0.1:23100/inventory/untrack/263327345316728832
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 204 No Content
date: Mon, 28 Dec 2026 15:28:51 GMT
```

### Stop it again, when it is not counted any more: 404

```http
POST http://127.0.0.1:23100/inventory/untrack/263327345316728832
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Mon, 28 Dec 2026 15:28:51 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

