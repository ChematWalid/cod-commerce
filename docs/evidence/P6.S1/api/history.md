# GET /inventory/history

Every movement, newest first. Needs `inventory.stock.view`; prices also `inventory.buy-prices`; the order is named only to a member who may see it.

### Of one variant

```http
GET http://127.0.0.1:23100/inventory/history?variantId=73
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b24-FB+20SisjhJJ9Xg/T+gKa9+muK0"
date: Tue, 29 Dec 2026 12:14:28 GMT

{
  "items": [
    {
      "id": "263640804625485824",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T12:14:26.032Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263640804172500992",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:25.924Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263640803740487680",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:25.821Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263640795276382208",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "price",
      "reason": "price_change",
      "bucket": "shelf",
      "direction": "none",
      "note": null,
      "recordedAt": "2026-12-29T12:14:23.803Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 1100,
      "previousPrice": 900,
      "isAlreadyPaid": false
    },
    {
      "id": "263640792222928896",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T12:14:23.075Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263640789475659776",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:22.420Z",
      "quantity": 3,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263640785415573504",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:21.452Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T12:14:26.032Z_263640804625485824",
    "endCursor": "2026-12-29T12:14:21.452Z_263640785415573504",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Of goods that were already paid for

```http
GET http://127.0.0.1:23100/inventory/history?variantId=76
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"534-I/4Jt+uRe4WNaeer89wm510Vho0"
date: Tue, 29 Dec 2026 12:14:28 GMT

{
  "items": [
    {
      "id": "263640793342808064",
      "storeId": "<STORE_DEMO>",
      "productId": "48",
      "variantId": "76",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:23.342Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 700,
      "previousPrice": null,
      "isAlreadyPaid": true
    },
    {
      "id": "263640790591344640",
      "storeId": "<STORE_DEMO>",
      "productId": "48",
      "variantId": "76",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:22.686Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 700,
      "previousPrice": null,
      "isAlreadyPaid": true
    },
    {
      "id": "263640787965710336",
      "storeId": "<STORE_DEMO>",
      "productId": "48",
      "variantId": "76",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:22.060Z",
      "quantity": 4,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 700,
      "previousPrice": null,
      "isAlreadyPaid": true
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T12:14:23.342Z_263640793342808064",
    "endCursor": "2026-12-29T12:14:22.060Z_263640787965710336",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### A page

```http
GET http://127.0.0.1:23100/inventory/history?limit=2
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b2-gQFGDCoV8FgghtO2ywt6UJOgqNU"
date: Tue, 29 Dec 2026 12:14:28 GMT

{
  "items": [
    {
      "id": "263640806286430209",
      "storeId": "<STORE_DEMO>",
      "productId": "47",
      "variantId": "75",
      "itemName": "Synthetic scarf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:26.428Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263640804625485824",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T12:14:26.032Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null,
      "isAlreadyPaid": false
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T12:14:26.428Z_263640806286430209",
    "endCursor": "2026-12-29T12:14:26.032Z_263640804625485824",
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

### The next page

```http
GET http://127.0.0.1:23100/inventory/history?limit=2&after=2026-12-29T12:14:26.032Z_263640804625485824
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b2-ASlnKhvkvejl4X6lDw5bBUpjkv0"
date: Tue, 29 Dec 2026 12:14:28 GMT

{
  "items": [
    {
      "id": "263640804172500992",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:25.924Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263640803740487680",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:25.821Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null,
      "isAlreadyPaid": false
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T12:14:25.924Z_263640804172500992",
    "endCursor": "2026-12-29T12:14:25.821Z_263640803740487680",
    "hasNextPage": true,
    "hasPreviousPage": true
  }
}
```

### Back to the page before

```http
GET http://127.0.0.1:23100/inventory/history?limit=2&before=2026-12-29T12:14:25.924Z_263640804172500992
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b2-gQFGDCoV8FgghtO2ywt6UJOgqNU"
date: Tue, 29 Dec 2026 12:14:28 GMT

{
  "items": [
    {
      "id": "263640806286430209",
      "storeId": "<STORE_DEMO>",
      "productId": "47",
      "variantId": "75",
      "itemName": "Synthetic scarf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:26.428Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263640804625485824",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T12:14:26.032Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null,
      "isAlreadyPaid": false
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T12:14:26.428Z_263640806286430209",
    "endCursor": "2026-12-29T12:14:26.032Z_263640804625485824",
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

### Corrections that took units off

```http
GET http://127.0.0.1:23100/inventory/history?reasons=correction&direction=out
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b6-F+THO8en4MhReMj1Cidx4noG9kw"
date: Tue, 29 Dec 2026 12:14:28 GMT

{
  "items": [
    {
      "id": "263640804625485824",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T12:14:26.032Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263640792222928896",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T12:14:23.075Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T12:14:26.032Z_263640804625485824",
    "endCursor": "2026-12-29T12:14:23.075Z_263640792222928896",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Another business names the variant: nothing

```http
GET http://127.0.0.1:23100/inventory/history?variantId=73
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"69-4x9o2SxvxMRgsZiVWa63wktb8WQ"
date: Tue, 29 Dec 2026 12:14:28 GMT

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
GET http://127.0.0.1:23100/inventory/history
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"10fd-YEVL9YZOBxo3evHuRu8Y0kD1f+c"
date: Tue, 29 Dec 2026 12:14:29 GMT

{
  "items": [
    {
      "id": "263640806286430209",
      "storeId": "<STORE_DEMO>",
      "productId": "47",
      "variantId": "75",
      "itemName": "Synthetic scarf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:26.428Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263640804625485824",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T12:14:26.032Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263640804172500992",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:25.924Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263640803740487680",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:25.821Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263640795276382208",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "price",
      "reason": "price_change",
      "bucket": "shelf",
      "direction": "none",
      "note": null,
      "recordedAt": "2026-12-29T12:14:23.803Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263640793342808064",
      "storeId": "<STORE_DEMO>",
      "productId": "48",
      "variantId": "76",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:23.342Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263640792222928896",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T12:14:23.075Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263640790591344640",
      "storeId": "<STORE_DEMO>",
      "productId": "48",
      "variantId": "76",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:22.686Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263640789475659776",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:22.420Z",
      "quantity": 3,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263640787965710336",
      "storeId": "<STORE_DEMO>",
      "productId": "48",
      "variantId": "76",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:22.060Z",
      "quantity": 4,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263640785499459584",
      "storeId": "<STORE_DEMO>",
      "productId": "46",
      "variantId": "74",
      "itemName": "Synthetic cap",
      "itemSku": "",
      "kind": "counted-none",
      "reason": "received",
      "bucket": "shelf",
      "direction": "none",
      "note": null,
      "recordedAt": "2026-12-29T12:14:21.472Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263640785415573504",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:21.452Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263640783544913920",
      "storeId": "<STORE_DEMO>",
      "productId": "49",
      "variantId": "77",
      "itemName": "Synthetic full shelf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:14:21.006Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T12:14:26.428Z_263640806286430209",
    "endCursor": "2026-12-29T12:14:21.006Z_263640783544913920",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### A member without inventory.stock.view: 403

```http
GET http://127.0.0.1:23100/inventory/history
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7c-xphiwAJHlTqvZTsY5su+b00B08E"
date: Tue, 29 Dec 2026 12:14:30 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T12:14:30.692Z",
  "path": "/inventory/history"
}
```

