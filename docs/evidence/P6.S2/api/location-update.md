# PATCH /inventory/locations/:id

Changes a location. Needs `inventory.locations.manage`.

### A new address

```http
PATCH http://127.0.0.1:23100/inventory/locations/264925160534970368
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "address": "3 Cite des Pins"
}

HTTP/1.1 204 No Content
date: Sat, 02 Jan 2027 01:18:01 GMT
```

### A member without the key: 403

```http
PATCH http://127.0.0.1:23100/inventory/locations/264925160534970368
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 9773d303-672d-4bb2-93c4-5d6c94902e8b

{
  "address": "x"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"91-ipUGT9FrNbLk/+1Gfcxm9UcQ/lA"
date: Sat, 02 Jan 2027 01:18:01 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:01.598Z",
  "path": "/inventory/locations/264925160534970368"
}
```

### Another business: 404

```http
PATCH http://127.0.0.1:23100/inventory/locations/264925160534970368
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 42cfdc26-e60a-4662-8b93-92f4bea02a19

{
  "address": "x"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"68-qgtw7MXCsiZTWfrsP8eMNFhmKK0"
date: Sat, 02 Jan 2027 01:18:01 GMT

{
  "statusCode": 404,
  "code": "inventory.location-not-found",
  "message": "This location is not in this store."
}
```

