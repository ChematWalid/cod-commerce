# PATCH /inventory/locations/:id

Changes a location. Needs `inventory.locations.manage`.

### A new address

```http
PATCH http://127.0.0.1:23100/inventory/locations/263626030206423040
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "address": "3 Cite des Pins"
}

HTTP/1.1 204 No Content
date: Tue, 29 Dec 2026 11:15:44 GMT
```

### A member without the key: 403

```http
PATCH http://127.0.0.1:23100/inventory/locations/263626030206423040
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 1ce47361-21cb-41fd-a377-6326c6c9c39c

{
  "address": "x"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"91-TIct+4S2u3loNsqCVuVUH+ly/dM"
date: Tue, 29 Dec 2026 11:15:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:15:45.134Z",
  "path": "/inventory/locations/263626030206423040"
}
```

### Another business: 404

```http
PATCH http://127.0.0.1:23100/inventory/locations/263626030206423040
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 3b9382c2-ce1f-483e-8075-5eebc59c104e

{
  "address": "x"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"68-qgtw7MXCsiZTWfrsP8eMNFhmKK0"
date: Tue, 29 Dec 2026 11:15:45 GMT

{
  "statusCode": 404,
  "code": "inventory.location-not-found",
  "message": "This location is not in this store."
}
```

