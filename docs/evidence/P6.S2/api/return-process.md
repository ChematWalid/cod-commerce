# POST /orders/returns/process/:id

`locationId` says where the good units go; without it, where the parcel left from. A closed one gives way to the default.

### The hub closed since: the unit goes to the default location

```http
POST http://127.0.0.1:23100/orders/returns/process/263626074120781824
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "products": [
    {
      "variantId": "73",
      "totalQuantity": 1,
      "damageQuantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"76-OVyU+Uz0mXK3zkFYCXyieoWcG68"
date: Tue, 29 Dec 2026 11:15:54 GMT

{
  "id": "263626074120781824",
  "lines": [
    {
      "productId": "45",
      "variantId": "73",
      "restockQty": 1,
      "damagedQty": 0,
      "missingQty": 0
    }
  ]
}
```

