# GET /inventory/summary

Units on the shelf, sellable, at carriers and damaged, with their value at buy price, and how many variants are low or out. Needs `inventory.stock.view`, on every store when no store is named; values also need `inventory.buy-prices` on every store counted.

### The whole business

```http
GET http://127.0.0.1:23100/inventory/summary
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"128-iFUYoLTwRdUCUCm6cFouV3DTVwU"
date: Mon, 28 Dec 2026 15:28:52 GMT

{
  "onShelf": {
    "units": 2147483654,
    "value": "1932735290000",
    "unitsWithoutPrice": 0
  },
  "sellable": {
    "units": 2147483654,
    "value": "1932735290000",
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
etag: W/"128-iFUYoLTwRdUCUCm6cFouV3DTVwU"
date: Mon, 28 Dec 2026 15:28:52 GMT

{
  "onShelf": {
    "units": 2147483654,
    "value": "1932735290000",
    "unitsWithoutPrice": 0
  },
  "sellable": {
    "units": 2147483654,
    "value": "1932735290000",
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
etag: W/"88-F/H4bMC3oC2O/1r2pAArtHQYCNk"
date: Mon, 28 Dec 2026 15:28:54 GMT

{
  "onShelf": {
    "units": 2147483654
  },
  "sellable": {
    "units": 2147483654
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
etag: W/"7c-UiO80rl/1+QLOlzj9nx4RGmxiwY"
date: Mon, 28 Dec 2026 15:28:55 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T15:28:55.077Z",
  "path": "/inventory/summary"
}
```

