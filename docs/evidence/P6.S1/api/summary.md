# GET /inventory/summary

Units on the shelf, sellable, at carriers and damaged, with their value at buy price, and how many variants are low or out. Needs `inventory.stock.view`, on every store when no store is named; values also need `inventory.buy-prices` on every store counted.

### The whole business

```http
GET http://127.0.0.1:23100/inventory/summary
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"128-6u02DISI7zxQaJMZvRcGpq4WMsU"
date: Tue, 29 Dec 2026 00:49:32 GMT

{
  "onShelf": {
    "units": 2147483661,
    "value": "1932735294900",
    "unitsWithoutPrice": 0
  },
  "sellable": {
    "units": 2147483661,
    "value": "1932735294900",
    "unitsWithoutPrice": 0
  },
  "atCarrier": {
    "units": 0,
    "value": "0",
    "unitsWithoutPrice": 0
  },
  "damaged": {
    "units": 0,
    "value": "0",
    "unitsWithoutPrice": 0
  },
  "lowCount": 0,
  "outCount": 1
}
```

### One store

```http
GET http://127.0.0.1:23100/inventory/summary?storeIds=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"128-6u02DISI7zxQaJMZvRcGpq4WMsU"
date: Tue, 29 Dec 2026 00:49:32 GMT

{
  "onShelf": {
    "units": 2147483661,
    "value": "1932735294900",
    "unitsWithoutPrice": 0
  },
  "sellable": {
    "units": 2147483661,
    "value": "1932735294900",
    "unitsWithoutPrice": 0
  },
  "atCarrier": {
    "units": 0,
    "value": "0",
    "unitsWithoutPrice": 0
  },
  "damaged": {
    "units": 0,
    "value": "0",
    "unitsWithoutPrice": 0
  },
  "lowCount": 0,
  "outCount": 1
}
```

### A member without inventory.buy-prices: no price, value or count of units without a price

```http
GET http://127.0.0.1:23100/inventory/summary?storeIds=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"88-9F7aREOVumAnioipGhF7q7id+dI"
date: Tue, 29 Dec 2026 00:49:34 GMT

{
  "onShelf": {
    "units": 2147483661
  },
  "sellable": {
    "units": 2147483661
  },
  "atCarrier": {
    "units": 0
  },
  "damaged": {
    "units": 0
  },
  "lowCount": 0,
  "outCount": 1
}
```

### A member without inventory.stock.view: 403

```http
GET http://127.0.0.1:23100/inventory/summary
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7c-lKEioSQE88JJLFo7eSKerPgWFDY"
date: Tue, 29 Dec 2026 00:49:35 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T00:49:35.881Z",
  "path": "/inventory/summary"
}
```

