# GET /inventory

The counted products, newest first, with their counted variants inside. Needs `inventory.stock.view`; a price also `inventory.buy-prices` on the product's store. Without `storeIds`: every store where the member may see stock.

### The first page of two

```http
GET http://127.0.0.1:23100/inventory?limit=2
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2d2-2R7UkPoW+18vR+1PgmfdOfNJlD0"
date: Tue, 29 Dec 2026 12:14:26 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "49",
      "title": "Synthetic full shelf",
      "variants": [
        {
          "id": "263640783490387968",
          "variantId": "77",
          "onHand": 2147483647,
          "allocated": 0,
          "sellable": 2147483647,
          "damaged": 0,
          "lowQuantity": 2,
          "price": 900,
          "name": "Synthetic full shelf",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "48",
      "title": "Synthetic owned goods",
      "variants": [
        {
          "id": "263640787932155904",
          "variantId": "76",
          "onHand": 7,
          "allocated": 0,
          "sellable": 7,
          "damaged": 0,
          "lowQuantity": null,
          "price": 700,
          "name": "Synthetic owned goods",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "49",
    "endCursor": "48",
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

### The next page

```http
GET http://127.0.0.1:23100/inventory?limit=2&after=48
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2a7-cv02mBl/XFG0Q9gb635mRstEDio"
date: Tue, 29 Dec 2026 12:14:27 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "46",
      "title": "Synthetic cap",
      "variants": [
        {
          "id": "263640785491070976",
          "variantId": "74",
          "onHand": 0,
          "allocated": 0,
          "sellable": 0,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "Synthetic cap",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": true
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "title": "Synthetic shirt",
      "variants": [
        {
          "id": "263640785369436160",
          "variantId": "73",
          "onHand": 7,
          "allocated": 0,
          "sellable": 7,
          "damaged": 0,
          "lowQuantity": 3,
          "price": 1100,
          "name": "Synthetic shirt",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "46",
    "endCursor": "45",
    "hasNextPage": false,
    "hasPreviousPage": true
  }
}
```

### Back to the first page

```http
GET http://127.0.0.1:23100/inventory?limit=2&before=46
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2d2-2R7UkPoW+18vR+1PgmfdOfNJlD0"
date: Tue, 29 Dec 2026 12:14:27 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "49",
      "title": "Synthetic full shelf",
      "variants": [
        {
          "id": "263640783490387968",
          "variantId": "77",
          "onHand": 2147483647,
          "allocated": 0,
          "sellable": 2147483647,
          "damaged": 0,
          "lowQuantity": 2,
          "price": 900,
          "name": "Synthetic full shelf",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "48",
      "title": "Synthetic owned goods",
      "variants": [
        {
          "id": "263640787932155904",
          "variantId": "76",
          "onHand": 7,
          "allocated": 0,
          "sellable": 7,
          "damaged": 0,
          "lowQuantity": null,
          "price": 700,
          "name": "Synthetic owned goods",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "49",
    "endCursor": "48",
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

### Both ways at once: 422

```http
GET http://127.0.0.1:23100/inventory?after=9&before=3
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"62-by0Kk8igS+iK5+O6c3C6Zp3A2H4"
date: Tue, 29 Dec 2026 12:14:27 GMT

{
  "statusCode": 422,
  "code": "inventory.invalid-input",
  "message": "Some of the details are not valid."
}
```

### What is sold out

```http
GET http://127.0.0.1:23100/inventory?status=out
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"187-ZRdEyjsM1v1zZ83REm5B9KapXMQ"
date: Tue, 29 Dec 2026 12:14:27 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "46",
      "title": "Synthetic cap",
      "variants": [
        {
          "id": "263640785491070976",
          "variantId": "74",
          "onHand": 0,
          "allocated": 0,
          "sellable": 0,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "Synthetic cap",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": true
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "46",
    "endCursor": "46",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Search by a part of the title

```http
GET http://127.0.0.1:23100/inventory?q=SHIRT
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"189-9wyre2gipL1tMwWQ6vHEieVmk9s"
date: Tue, 29 Dec 2026 12:14:27 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "title": "Synthetic shirt",
      "variants": [
        {
          "id": "263640785369436160",
          "variantId": "73",
          "onHand": 7,
          "allocated": 0,
          "sellable": 7,
          "damaged": 0,
          "lowQuantity": 3,
          "price": 1100,
          "name": "Synthetic shirt",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "45",
    "endCursor": "45",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### A status it does not know: 422

```http
GET http://127.0.0.1:23100/inventory?status=plenty
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"62-by0Kk8igS+iK5+O6c3C6Zp3A2H4"
date: Tue, 29 Dec 2026 12:14:27 GMT

{
  "statusCode": 422,
  "code": "inventory.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A store of another business: 403, as for one that does not exist

```http
GET http://127.0.0.1:23100/inventory?storeIds=<STORE_SECOND>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"b5-SwlOPTTAjKb3ywti5VYCByVKsGU"
date: Tue, 29 Dec 2026 12:14:27 GMT

{
  "statusCode": 403,
  "code": "inventory.store-stock-forbidden",
  "message": "You can’t see the stock of one of these stores. Choose other stores, or ask your team’s admin for access."
}
```

### Another business sees its own stock only

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"69-4x9o2SxvxMRgsZiVWa63wktb8WQ"
date: Tue, 29 Dec 2026 12:14:27 GMT

{
  "items": [],
  "pageInfo": {
    "startCursor": null,
    "endCursor": null,
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### A member without inventory.buy-prices: no price, value or count of units without a price

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4e1-m+aY1UI7q8potrVtyTJxtF6HOu4"
date: Tue, 29 Dec 2026 12:14:29 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "49",
      "title": "Synthetic full shelf",
      "variants": [
        {
          "id": "263640783490387968",
          "variantId": "77",
          "onHand": 2147483647,
          "allocated": 0,
          "sellable": 2147483647,
          "damaged": 0,
          "lowQuantity": 2,
          "name": "Synthetic full shelf",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "48",
      "title": "Synthetic owned goods",
      "variants": [
        {
          "id": "263640787932155904",
          "variantId": "76",
          "onHand": 7,
          "allocated": 0,
          "sellable": 7,
          "damaged": 0,
          "lowQuantity": null,
          "name": "Synthetic owned goods",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "46",
      "title": "Synthetic cap",
      "variants": [
        {
          "id": "263640785491070976",
          "variantId": "74",
          "onHand": 0,
          "allocated": 0,
          "sellable": 0,
          "damaged": 0,
          "lowQuantity": null,
          "name": "Synthetic cap",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": true
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "title": "Synthetic shirt",
      "variants": [
        {
          "id": "263640785369436160",
          "variantId": "73",
          "onHand": 7,
          "allocated": 0,
          "sellable": 7,
          "damaged": 0,
          "lowQuantity": 3,
          "name": "Synthetic shirt",
          "sku": "",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "49",
    "endCursor": "45",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### A member without inventory.stock.view: 403

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"74-SN5RMUadmXIAMKBTRoYAQTtSbxI"
date: Tue, 29 Dec 2026 12:14:30 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T12:14:30.592Z",
  "path": "/inventory"
}
```

