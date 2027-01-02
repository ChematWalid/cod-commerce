# POST /inventory/locations/:id/reopen

Reopens a closed location. Needs `inventory.locations.manage`.

### Reopen the hub

```http
POST http://127.0.0.1:23100/inventory/locations/264925160534970368/reopen
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:13 GMT
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/locations/264925160534970368/reopen
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: cde0a07a-e0ec-4409-b424-a14c9c5401b9

{}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"98-7lt6ejDad/WTPxOiIBbM6Muud6g"
date: Sat, 02 Jan 2027 01:18:14 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:14.494Z",
  "path": "/inventory/locations/264925160534970368/reopen"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/locations/264925160534970368/reopen
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: db3868da-9602-4bf5-b45d-15861be105b4

{}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"68-qgtw7MXCsiZTWfrsP8eMNFhmKK0"
date: Sat, 02 Jan 2027 01:18:14 GMT

{
  "statusCode": 404,
  "code": "inventory.location-not-found",
  "message": "This location is not in this store."
}
```

