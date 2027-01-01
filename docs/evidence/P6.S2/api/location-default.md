# POST /inventory/locations/:id/default

Makes a location the one orders leave from. Needs `inventory.locations.manage`.

### The shop, which holds no red bag, becomes the default

```http
POST http://127.0.0.1:23100/inventory/locations/263626029711495168/default
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 204 No Content
date: Tue, 29 Dec 2026 11:15:55 GMT
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/locations/263626029711495168/default
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 3f73f892-2030-4dbb-a0fe-5e4d294c7e28

{}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"99-tLpujoRQrHmZDniv6zm1hzx6f7I"
date: Tue, 29 Dec 2026 11:15:56 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:15:56.004Z",
  "path": "/inventory/locations/263626029711495168/default"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/locations/263626029711495168/default
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 014fa002-d587-4d06-a4e3-dfc6b827a708

{}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"68-qgtw7MXCsiZTWfrsP8eMNFhmKK0"
date: Tue, 29 Dec 2026 11:15:56 GMT

{
  "statusCode": 404,
  "code": "inventory.location-not-found",
  "message": "This location is not in this store."
}
```

