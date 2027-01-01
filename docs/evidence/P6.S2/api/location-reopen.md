# POST /inventory/locations/:id/reopen

Reopens a closed location. Needs `inventory.locations.manage`.

### Reopen the hub

```http
POST http://127.0.0.1:23100/inventory/locations/263626030206423040/reopen
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 204 No Content
date: Tue, 29 Dec 2026 11:15:54 GMT
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/locations/263626030206423040/reopen
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 6830d0c5-d6b0-43fa-b305-986ef112ae44

{}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"98-xT9URSldx43WM3uujzD8JzkqVmM"
date: Tue, 29 Dec 2026 11:15:55 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:15:55.229Z",
  "path": "/inventory/locations/263626030206423040/reopen"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/locations/263626030206423040/reopen
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 27f31dfd-28a3-4f4f-8511-a4fba36a741e

{}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"68-qgtw7MXCsiZTWfrsP8eMNFhmKK0"
date: Tue, 29 Dec 2026 11:15:55 GMT

{
  "statusCode": 404,
  "code": "inventory.location-not-found",
  "message": "This location is not in this store."
}
```

