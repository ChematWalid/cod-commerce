# GET /inventory/order-costs/missing

The products that left without a buy price. Needs `inventory.buy-prices`.

### The scarf left once without a buy price

```http
GET http://127.0.0.1:23100/inventory/order-costs/missing
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"185-oF4sTVZets9SMu5AFU5PoJW0bpM"
date: Sat, 02 Jan 2027 09:39:32 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "variantId": "80",
      "productId": "52",
      "sku": "",
      "title": "Synthetic scarf",
      "name": "Synthetic scarf",
      "orders": 1,
      "units": 1,
      "lostUnits": 0,
      "missing": 1,
      "isCounted": false,
      "price": null,
      "storeName": "Demo Store",
      "isStoreArchived": false,
      "mayFill": true
    }
  ],
  "packagings": [],
  "pageInfo": {
    "startCursor": "80",
    "endCursor": "80",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### A member without the permission: 403

```http
GET http://127.0.0.1:23100/inventory/order-costs/missing
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"88-NeHY+5hGR3FirKGIMNDFqN/kjso"
date: Sat, 02 Jan 2027 09:39:32 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:32.938Z",
  "path": "/inventory/order-costs/missing"
}
```

### No order of the scarf is left

```http
GET http://127.0.0.1:23100/inventory/order-costs/missing
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"79-j1twAaji5MzjsicXpEW0SFWF/zU"
date: Sat, 02 Jan 2027 09:39:33 GMT

{
  "items": [],
  "packagings": [],
  "pageInfo": {
    "startCursor": null,
    "endCursor": null,
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

