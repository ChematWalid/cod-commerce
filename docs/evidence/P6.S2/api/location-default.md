# POST /inventory/locations/:id/default

Makes a location the one orders leave from. Needs `inventory.locations.manage`.

### The shop, which holds no red bag, becomes the default

```http
POST http://127.0.0.1:23100/inventory/locations/264925160056819712/default
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:17 GMT
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/locations/264925160056819712/default
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: ab38e91e-d384-4e93-a81a-653f6f719508

{}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"99-L4yI/qNReUB1qLmdCHa7KBSZxhU"
date: Sat, 02 Jan 2027 01:18:18 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:18.044Z",
  "path": "/inventory/locations/264925160056819712/default"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/locations/264925160056819712/default
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: ab667567-961a-40d1-8330-bcb8699a8638

{}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"68-qgtw7MXCsiZTWfrsP8eMNFhmKK0"
date: Sat, 02 Jan 2027 01:18:18 GMT

{
  "statusCode": 404,
  "code": "inventory.location-not-found",
  "message": "This location is not in this store."
}
```

