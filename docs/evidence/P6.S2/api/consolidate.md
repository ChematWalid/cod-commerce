# POST /inventory/locations/consolidate

Brings all stock into one location, a step at a time. Needs `inventory.stock.transfer` and `inventory.locations.view`.

### Everything back into the first location

```http
POST http://127.0.0.1:23100/inventory/locations/consolidate
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "toLocationId": "<STORE_SECOND>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"a-MwpHAYZM0gPZfMddXL4bcZ8Pn54"
date: Tue, 29 Dec 2026 11:18:19 GMT

{
  "left": 0
}
```

### Another business's location: 404

```http
POST http://127.0.0.1:23100/inventory/locations/consolidate
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "toLocationId": "263626029178818560"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"68-qgtw7MXCsiZTWfrsP8eMNFhmKK0"
date: Tue, 29 Dec 2026 11:18:19 GMT

{
  "statusCode": 404,
  "code": "inventory.location-not-found",
  "message": "This location is not in this store."
}
```

### Without inventory.stock.transfer: 403

```http
POST http://127.0.0.1:23100/inventory/locations/consolidate
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "toLocationId": "263626029178818560"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8a-7lgXlTLXJR8WcnwZEEv1dHycnUs"
date: Tue, 29 Dec 2026 11:18:20 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:18:20.002Z",
  "path": "/inventory/locations/consolidate"
}
```

