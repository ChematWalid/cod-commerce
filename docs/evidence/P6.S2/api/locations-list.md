# GET /inventory/locations

The store's locations. Needs `inventory.locations.view`.

### A store starts with one location

```http
GET http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b8-6dr/CM0Ofh9ddZ6l/w2H0pGigfE"
date: Sat, 02 Jan 2027 01:17:59 GMT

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
etag: W/"2f0-I1w1eKNM85+fs/E5Eu+Hw71+WLA"
date: Sat, 02 Jan 2027 01:18:02 GMT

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
      "id": "264925159498977280",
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
      "id": "264925160056819712",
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
      "id": "264925160534970368",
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
Idempotency-Key: ae6d04d4-41f3-4242-abd8-92dde0608df9

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7e-zfXVtrt9bJZF3Ltn2uSd1SKowo8"
date: Sat, 02 Jan 2027 01:18:03 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:03.148Z",
  "path": "/inventory/locations"
}
```

### Another business: 200

```http
GET http://127.0.0.1:23100/inventory/locations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Idempotency-Key: f3742d3a-bb69-4b18-ad50-8a6c56443365

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"ba-TbiaWQvQ5w/H0Z4/6MPoM2nbA6g"
date: Sat, 02 Jan 2027 01:18:03 GMT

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
etag: W/"ba-TbiaWQvQ5w/H0Z4/6MPoM2nbA6g"
date: Sat, 02 Jan 2027 01:22:04 GMT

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

