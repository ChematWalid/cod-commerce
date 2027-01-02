# POST /inventory/locations

Adds a location. Needs `inventory.locations.manage`.

### Add Oran depot

```http
POST http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: ddcf5068-611f-495b-a6db-f444c3cf7bb4

{
  "name": "Oran depot",
  "kind": "warehouse",
  "wilayaCode": "31",
  "address": "1 Rue Didouche",
  "shipsFromHere": true
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-eu0FDD1B6AC9FTMbh3d0ZzHbB5o"
date: Sat, 02 Jan 2027 01:18:00 GMT

{
  "id": "264925159498977280"
}
```

### Add محل باب الوادي

```http
POST http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: cc98ac19-d1c2-46dc-9211-b66967b1e013

{
  "name": "محل باب الوادي",
  "kind": "shop",
  "wilayaCode": "16",
  "address": "1 Rue Didouche",
  "shipsFromHere": true
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-JvsVdj27VBs0F5o/mbzfq/KKcEQ"
date: Sat, 02 Jan 2027 01:18:00 GMT

{
  "id": "264925160056819712"
}
```

### Add Old transit hub

```http
POST http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 85c3d0f7-bb09-4ed0-82fb-c961614cb29a

{
  "name": "Old transit hub",
  "kind": "carrier_hub",
  "wilayaCode": "09",
  "address": "1 Rue Didouche",
  "shipsFromHere": true
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-ukksJxZ16m4hdoqQwue6q0Prsmw"
date: Sat, 02 Jan 2027 01:18:00 GMT

{
  "id": "264925160534970368"
}
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 598d4c46-6549-4069-9710-ee92bbaf9afa

{
  "name": "Refused",
  "kind": "shop",
  "wilayaCode": "16",
  "address": "1 Rue Didouche",
  "shipsFromHere": true
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7e-oyW/CTU3f2bnVgAWQLNdB8GPywo"
date: Sat, 02 Jan 2027 01:18:00 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:00.994Z",
  "path": "/inventory/locations"
}
```

