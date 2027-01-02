# POST /inventory/locations/:id/close

Closes an empty location. Needs `inventory.locations.manage`.

### Close the empty hub

```http
POST http://127.0.0.1:23100/inventory/locations/264925160534970368/close
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:12 GMT
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/locations/264925159498977280/close
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: fa56f3f3-4b9e-4303-bc25-31a9f32c5de3

{}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"97-ZOrdRz4p4Zf9ckapRCevidmCPWM"
date: Sat, 02 Jan 2027 01:18:13 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:13.141Z",
  "path": "/inventory/locations/264925159498977280/close"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/locations/264925159498977280/close
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: b434634a-361b-4f6f-8e95-c498aaae0fcd

{}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"68-qgtw7MXCsiZTWfrsP8eMNFhmKK0"
date: Sat, 02 Jan 2027 01:18:13 GMT

{
  "statusCode": 404,
  "code": "inventory.location-not-found",
  "message": "This location is not in this store."
}
```

### A location that holds stock stays open: 409

```http
POST http://127.0.0.1:23100/inventory/locations/264925159498977280/close
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"8a-CWSxoFLbkm6tvo6pTVXqtu9L0fs"
date: Sat, 02 Jan 2027 01:18:13 GMT

{
  "statusCode": 409,
  "code": "inventory.location-holds-stock",
  "message": "This location still holds stock. Move it to another location first."
}
```

### Close it again

```http
POST http://127.0.0.1:23100/inventory/locations/264925160534970368/close
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:14 GMT
```

