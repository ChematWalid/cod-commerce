# GET /inventory/locations

The store's locations. Needs `inventory.locations.view`.

### A store starts with one location

```http
GET http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b8-DwZSMcSwdhX6+ACmFlhcUO2X/rg"
date: Tue, 29 Dec 2026 11:15:43 GMT

{
  "locations": [
    {
      "id": "<STORE_DEMO>",
      "name": "Demo Store",
      "kind": "warehouse",
      "wilayaCode": null,
      "address": null,
      "shipsFromHere": true,
      "isDefault": true,
      "holdsRest": true,
      "isOpen": true
    }
  ]
}
```

### Four locations

```http
GET http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2f0-F94woO967NK0PmHTi5T+hkzRMBY"
date: Tue, 29 Dec 2026 11:15:46 GMT

{
  "locations": [
    {
      "id": "<STORE_DEMO>",
      "name": "Demo Store",
      "kind": "warehouse",
      "wilayaCode": null,
      "address": null,
      "shipsFromHere": true,
      "isDefault": true,
      "holdsRest": true,
      "isOpen": true
    },
    {
      "id": "263626029178818560",
      "name": "Oran depot",
      "kind": "warehouse",
      "wilayaCode": "31",
      "address": "1 Rue Didouche",
      "shipsFromHere": true,
      "isDefault": false,
      "holdsRest": false,
      "isOpen": true
    },
    {
      "id": "263626029711495168",
      "name": "محل باب الوادي",
      "kind": "shop",
      "wilayaCode": "16",
      "address": "1 Rue Didouche",
      "shipsFromHere": true,
      "isDefault": false,
      "holdsRest": false,
      "isOpen": true
    },
    {
      "id": "263626030206423040",
      "name": "Old transit hub",
      "kind": "carrier_hub",
      "wilayaCode": "09",
      "address": "3 Cite des Pins",
      "shipsFromHere": true,
      "isDefault": false,
      "holdsRest": false,
      "isOpen": true
    }
  ]
}
```

### A member without the key: 403

```http
GET http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Idempotency-Key: c0d60873-7d29-43d0-a3f7-6dba399145e8

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7e-ngE7IyD3L59SYWL5mB4eKCstLnQ"
date: Tue, 29 Dec 2026 11:15:46 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:15:46.879Z",
  "path": "/inventory/locations"
}
```

### Another business: 200

```http
GET http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Idempotency-Key: ccd2fe53-9bc3-4330-8a1e-5de3be276b6f

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"ba-N6XEAPHp9SMMWW9yGKf/4jpAFFY"
date: Tue, 29 Dec 2026 11:15:46 GMT

{
  "locations": [
    {
      "id": "<STORE_SECOND>",
      "name": "Second Store",
      "kind": "warehouse",
      "wilayaCode": null,
      "address": null,
      "shipsFromHere": true,
      "isDefault": true,
      "holdsRest": true,
      "isOpen": true
    }
  ]
}
```

### Another business sees only its own location

```http
GET http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"ba-N6XEAPHp9SMMWW9yGKf/4jpAFFY"
date: Tue, 29 Dec 2026 11:18:18 GMT

{
  "locations": [
    {
      "id": "<STORE_SECOND>",
      "name": "Second Store",
      "kind": "warehouse",
      "wilayaCode": null,
      "address": null,
      "shipsFromHere": true,
      "isDefault": true,
      "holdsRest": true,
      "isOpen": true
    }
  ]
}
```

