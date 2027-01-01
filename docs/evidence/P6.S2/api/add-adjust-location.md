# POST /inventory/batch and /inventory/adjust/:id, with a location

`locationId` is where the units are; without it, the default. Naming one also needs `inventory.locations.view`.

### Two received at the depot

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0a623a13-1131-4fba-b771-4180eb4c7ac6

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 2
    }
  ],
  "locationId": "263626029178818560"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"8c-svBwdzHfJIASPWofdulV8wZstKM"
date: Tue, 29 Dec 2026 11:18:16 GMT

{
  "items": [
    {
      "id": "263626028071522304",
      "variantId": "73",
      "onHand": 20,
      "allocated": 0,
      "sellable": 20,
      "damaged": 0,
      "lowQuantity": null,
      "price": null
    }
  ]
}
```

### One damaged at the depot

```http
POST http://127.0.0.1:23100/inventory/adjust/263626028071522304
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 5d9d2edf-127b-4ba2-b62f-0b643c85a4ce

{
  "delta": -1,
  "reason": "damaged",
  "locationId": "263626029178818560"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"80-UPwpt3awv3YPH6no/DxRrO0kyMQ"
date: Tue, 29 Dec 2026 11:18:16 GMT

{
  "id": "263626028071522304",
  "variantId": "73",
  "onHand": 19,
  "allocated": 0,
  "sellable": 19,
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
Idempotency-Key: b5ae95eb-3632-4cec-b4ca-8d353ebedada

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 2
    }
  ],
  "locationId": "263626029178818560"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7a-t7bOJHO+bJmKAJSQzCdTKvcMp8s"
date: Tue, 29 Dec 2026 11:18:17 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:18:17.135Z",
  "path": "/inventory/batch"
}
```

### The same for an adjustment: 403

```http
POST http://127.0.0.1:23100/inventory/adjust/263626028071522304
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 434171ce-7522-42b5-a045-cf82acf06898

{
  "delta": -1,
  "reason": "damaged",
  "locationId": "263626029178818560"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8e-mPT6o+kxzdCG5buxDAvw/K43GGo"
date: Tue, 29 Dec 2026 11:18:17 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:18:17.176Z",
  "path": "/inventory/adjust/263626028071522304"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/adjust/263626028071522304
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 5a7e3da2-2084-4b49-8d21-673d6cbf46cd

{
  "delta": -1,
  "reason": "damaged",
  "locationId": "263626029178818560"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Tue, 29 Dec 2026 11:18:17 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

