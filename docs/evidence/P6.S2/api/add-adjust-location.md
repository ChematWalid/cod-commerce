# POST /inventory/batch and /inventory/adjust/:id, with a location

`locationId` is where the units are; without it, the default. Naming one also needs `inventory.locations.view`.

### Two received at the depot

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 405fcbd0-514e-4af4-b32a-631b47a5efd6

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 2
    }
  ],
  "locationId": "264925159498977280"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"8c-6l1QxT7LuiK9//iBxdOwWXev2D0"
date: Sat, 02 Jan 2027 01:22:02 GMT

{
  "items": [
    {
      "id": "264925158647533568",
      "variantId": "73",
      "onHand": 19,
      "allocated": 0,
      "sellable": 19,
      "damaged": 0,
      "lowQuantity": null,
      "price": null
    }
  ]
}
```

### One damaged at the depot

```http
POST http://127.0.0.1:23100/inventory/adjust/264925158647533568
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 8dbefe18-6c70-4b01-9e7b-b2b16647a39d

{
  "delta": -1,
  "reason": "damaged",
  "locationId": "264925159498977280"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"80-DtQlEppcv/Svo2ohplb3corn1XM"
date: Sat, 02 Jan 2027 01:22:02 GMT

{
  "id": "264925158647533568",
  "variantId": "73",
  "onHand": 18,
  "allocated": 0,
  "sellable": 18,
  "damaged": 1,
  "lowQuantity": null,
  "price": null
}
```

### Naming a location without inventory.locations.view: 403

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d21eaec9-795f-417f-bbc1-792013d5ea65

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 2
    }
  ],
  "locationId": "264925159498977280"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7a-zqMpPIbv1q6ELcMV1qLKLx9m6Ns"
date: Sat, 02 Jan 2027 01:22:02 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:22:02.783Z",
  "path": "/inventory/batch"
}
```

### The same for an adjustment: 403

```http
POST http://127.0.0.1:23100/inventory/adjust/264925158647533568
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 950a2e92-1d6d-433d-bde9-f0bdf0b7561a

{
  "delta": -1,
  "reason": "damaged",
  "locationId": "264925159498977280"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8e-Aik3Zg1350klKTrnn3HWspY3/oI"
date: Sat, 02 Jan 2027 01:22:02 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:22:02.819Z",
  "path": "/inventory/adjust/264925158647533568"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/adjust/264925158647533568
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 943cf8b1-ab32-488c-b1a3-02dea4068041

{
  "delta": -1,
  "reason": "damaged",
  "locationId": "264925159498977280"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Sat, 02 Jan 2027 01:22:02 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

