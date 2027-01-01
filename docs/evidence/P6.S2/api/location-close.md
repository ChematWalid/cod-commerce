# POST /inventory/locations/:id/close

Closes an empty location. Needs `inventory.locations.manage`.

### Close the empty hub

```http
POST http://127.0.0.1:23100/inventory/locations/263626030206423040/close
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 204 No Content
date: Tue, 29 Dec 2026 11:15:53 GMT
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/locations/263626029178818560/close
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0a18c297-7485-4b14-bee1-a13475433f9a

{}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"97-YSk17hKPwBx9xSIwW9A5R3CAFa8"
date: Tue, 29 Dec 2026 11:15:53 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:15:53.714Z",
  "path": "/inventory/locations/263626029178818560/close"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/locations/263626029178818560/close
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 73ef8184-4980-4d46-8dcf-72c97ad7906f

{}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"68-qgtw7MXCsiZTWfrsP8eMNFhmKK0"
date: Tue, 29 Dec 2026 11:15:53 GMT

{
  "statusCode": 404,
  "code": "inventory.location-not-found",
  "message": "This location is not in this store."
}
```

### A location that holds stock stays open: 409

```http
POST http://127.0.0.1:23100/inventory/locations/263626029178818560/close
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"8a-CWSxoFLbkm6tvo6pTVXqtu9L0fs"
date: Tue, 29 Dec 2026 11:15:53 GMT

{
  "statusCode": 409,
  "code": "inventory.location-holds-stock",
  "message": "This location still holds stock. Move it to another location first."
}
```

### Close it again

```http
POST http://127.0.0.1:23100/inventory/locations/263626030206423040/close
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 204 No Content
date: Tue, 29 Dec 2026 11:15:55 GMT
```

