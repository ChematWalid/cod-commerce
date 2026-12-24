# POST /delivery/carriers, refused

Nothing is saved. The address check shown here is the one on the typed value; the check of what a public name resolves to is in the real HTTP client, which this run replaces.

### A private address: 400, the field is named

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "ecotrack",
  "name": "Private",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "baseUrl": "https://192.168.1.10",
    "apiToken": "[REDACTED]"
  }
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"ba-lLk+Kk1iLEM/oNrM9uWgvMil27s"

{
  "statusCode": 400,
  "code": "carriers.fields-invalid",
  "message": "Check the connection fields that are marked.",
  "path": "/delivery/carriers",
  "fields": [
    {
      "field": "baseUrl",
      "problem": "format"
    }
  ]
}
```

### An address without https: 400

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "ecotrack",
  "name": "Plain",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "baseUrl": "http://carrier.example.test",
    "apiToken": "[REDACTED]"
  }
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"ba-lLk+Kk1iLEM/oNrM9uWgvMil27s"

{
  "statusCode": 400,
  "code": "carriers.fields-invalid",
  "message": "Check the connection fields that are marked.",
  "path": "/delivery/carriers",
  "fields": [
    {
      "field": "baseUrl",
      "problem": "format"
    }
  ]
}
```

### The carrier refuses the token: 422

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "dhd",
  "name": "Wrong token",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiToken": "[REDACTED]"
  }
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"a2-R6z+8B4VKx32IGUi4YHsjA8mfEs"

{
  "statusCode": 422,
  "code": "carriers.auth-failed",
  "message": "The delivery company refused these credentials. Check them and try again.",
  "path": "/delivery/carriers"
}
```

