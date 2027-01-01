# POST /inventory/locations

Adds a location. Needs `inventory.locations.manage`.

### Add Oran depot

```http
POST http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: df1cac04-3d83-401b-b20f-235a471f6ed6

{
  "name": "Oran depot",
  "kind": "warehouse",
  "wilayaCode": "31",
  "address": "1 Rue Didouche",
  "shipsFromHere": true
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-dbMoEiLs+02wkqlg0kCdX+yQszQ"
date: Tue, 29 Dec 2026 11:15:43 GMT

{
  "id": "263626029178818560"
}
```

### Add محل باب الوادي

```http
POST http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: dd4d37c0-17e7-4022-8dcd-f368c0efb4ad

{
  "name": "محل باب الوادي",
  "kind": "shop",
  "wilayaCode": "16",
  "address": "1 Rue Didouche",
  "shipsFromHere": true
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-IEp0ACfHNKwAudgequRuYzyDHUs"
date: Tue, 29 Dec 2026 11:15:43 GMT

{
  "id": "263626029711495168"
}
```

### Add Old transit hub

```http
POST http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 66ff6825-0248-459c-93ee-dcd6a914b273

{
  "name": "Old transit hub",
  "kind": "carrier_hub",
  "wilayaCode": "09",
  "address": "1 Rue Didouche",
  "shipsFromHere": true
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-cx7dGEsAQ3i8Se6FBGh3s9zFUaQ"
date: Tue, 29 Dec 2026 11:15:43 GMT

{
  "id": "263626030206423040"
}
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 2ba5c6bf-7e1f-4489-baa9-63facd67b240

{
  "name": "Refused",
  "kind": "shop",
  "wilayaCode": "16",
  "address": "1 Rue Didouche",
  "shipsFromHere": true
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7e-jCpbzgbNo+huE2irss1M/1PiWAA"
date: Tue, 29 Dec 2026 11:15:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:15:44.445Z",
  "path": "/inventory/locations"
}
```

