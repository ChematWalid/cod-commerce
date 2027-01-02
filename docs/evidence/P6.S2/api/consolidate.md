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
date: Sat, 02 Jan 2027 01:22:04 GMT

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
  "toLocationId": "264925159498977280"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"68-qgtw7MXCsiZTWfrsP8eMNFhmKK0"
date: Sat, 02 Jan 2027 01:22:04 GMT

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
  "toLocationId": "264925159498977280"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8a-kWBXIxBLerVIwkoK0DfwnCgYn8s"
date: Sat, 02 Jan 2027 01:22:05 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:22:05.163Z",
  "path": "/inventory/locations/consolidate"
}
```

