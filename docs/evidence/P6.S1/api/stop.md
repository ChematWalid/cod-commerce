# POST /inventory/untrack/:id

Stops counting an item. Needs `inventory.stock.stop-counting`. No body and no Idempotency-Key.

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/untrack/263468417133056000
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8f-Rq+KuytnLrxktmkZhIOhh8fQthI"
date: Tue, 29 Dec 2026 00:49:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T00:49:29.620Z",
  "path": "/inventory/untrack/263468417133056000"
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/untrack/263468440474357760
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Tue, 29 Dec 2026 00:49:31 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### Stop counting: 204

```http
POST http://127.0.0.1:23100/inventory/untrack/263468440474357760
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 204 No Content
date: Tue, 29 Dec 2026 00:49:31 GMT
```

### Stop it again, when it is not counted any more: 404

```http
POST http://127.0.0.1:23100/inventory/untrack/263468440474357760
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Tue, 29 Dec 2026 00:49:31 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

