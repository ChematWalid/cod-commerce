# GET /inventory/history

Every movement, newest first. Needs `inventory.stock.view`; prices also `inventory.buy-prices`; the order is named only to a member who may see it.

### Of one variant

```http
GET http://127.0.0.1:23100/inventory/history?variantId=69
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"a8a-xHWBmevlx0x1KnGNbsb/ntgZOCU"
date: Tue, 29 Dec 2026 00:24:01 GMT

{
  "items": [
    {
      "id": "263462015689822208",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.428Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null
    },
    {
      "id": "263462015287169024",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.332Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null
    },
    {
      "id": "263462014884515840",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.236Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null
    },
    {
      "id": "263462006525267968",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "price",
      "reason": "price_change",
      "bucket": "shelf",
      "direction": "none",
      "note": null,
      "recordedAt": "2026-12-29T00:23:57.243Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 1100,
      "previousPrice": 900
    },
    {
      "id": "263462004193234944",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T00:23:56.687Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null
    },
    {
      "id": "263462001802481664",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:56.117Z",
      "quantity": 3,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null
    },
    {
      "id": "263461998807748609",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:55.403Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T00:23:59.428Z_263462015689822208",
    "endCursor": "2026-12-29T00:23:55.403Z_263461998807748609",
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
etag: W/"386-DrZWe1VkIpHt0dugYMbC+AJ/ZuU"
date: Tue, 29 Dec 2026 00:24:01 GMT

{
  "items": [
    {
      "id": "263462017304629249",
      "storeId": "<STORE_DEMO>",
      "productId": "43",
      "variantId": "71",
      "itemName": "Synthetic scarf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.814Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null
    },
    {
      "id": "263462015689822208",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.428Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T00:23:59.814Z_263462017304629249",
    "endCursor": "2026-12-29T00:23:59.428Z_263462015689822208",
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

### The next page

```http
GET http://127.0.0.1:23100/inventory/history?limit=2&after=2026-12-29T00:23:59.428Z_263462015689822208
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"386-NCwtbqXGAmj5qsFF+aWzeTENm5A"
date: Tue, 29 Dec 2026 00:24:01 GMT

{
  "items": [
    {
      "id": "263462015287169024",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.332Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null
    },
    {
      "id": "263462014884515840",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.236Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T00:23:59.332Z_263462015287169024",
    "endCursor": "2026-12-29T00:23:59.236Z_263462014884515840",
    "hasNextPage": true,
    "hasPreviousPage": true
  }
}
```

### Back to the page before

```http
GET http://127.0.0.1:23100/inventory/history?limit=2&before=2026-12-29T00:23:59.332Z_263462015287169024
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"386-DrZWe1VkIpHt0dugYMbC+AJ/ZuU"
date: Tue, 29 Dec 2026 00:24:01 GMT

{
  "items": [
    {
      "id": "263462017304629249",
      "storeId": "<STORE_DEMO>",
      "productId": "43",
      "variantId": "71",
      "itemName": "Synthetic scarf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.814Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null
    },
    {
      "id": "263462015689822208",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.428Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T00:23:59.814Z_263462017304629249",
    "endCursor": "2026-12-29T00:23:59.428Z_263462015689822208",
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
etag: W/"38a-4wVw7vDTZHFmJR1VVEgNoBxLzA0"
date: Tue, 29 Dec 2026 00:24:02 GMT

{
  "items": [
    {
      "id": "263462015689822208",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.428Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null,
      "price": 1100,
      "previousPrice": null
    },
    {
      "id": "263462004193234944",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T00:23:56.687Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T00:23:59.428Z_263462015689822208",
    "endCursor": "2026-12-29T00:23:56.687Z_263462004193234944",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Another business names the variant: nothing

```http
GET http://127.0.0.1:23100/inventory/history?variantId=69
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"69-4x9o2SxvxMRgsZiVWa63wktb8WQ"
date: Tue, 29 Dec 2026 00:24:02 GMT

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
etag: W/"d3d-+RDjU5FKbCuwf4Bnh3R2AtsMMTk"
date: Tue, 29 Dec 2026 00:24:03 GMT

{
  "items": [
    {
      "id": "263462017304629249",
      "storeId": "<STORE_DEMO>",
      "productId": "43",
      "variantId": "71",
      "itemName": "Synthetic scarf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.814Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263462015689822208",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.428Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263462015287169024",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.332Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263462014884515840",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:59.236Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263462006525267968",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "price",
      "reason": "price_change",
      "bucket": "shelf",
      "direction": "none",
      "note": null,
      "recordedAt": "2026-12-29T00:23:57.243Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263462004193234944",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "correction",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T00:23:56.687Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263462001802481664",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:56.117Z",
      "quantity": 3,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263461998870663168",
      "storeId": "<STORE_DEMO>",
      "productId": "42",
      "variantId": "70",
      "itemName": "Synthetic cap",
      "itemSku": "",
      "kind": "counted-none",
      "reason": "received",
      "bucket": "shelf",
      "direction": "none",
      "note": null,
      "recordedAt": "2026-12-29T00:23:55.418Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263461998807748609",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:55.403Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263461996681236480",
      "storeId": "<STORE_DEMO>",
      "productId": "44",
      "variantId": "72",
      "itemName": "Synthetic full shelf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:23:54.896Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T00:23:59.814Z_263462017304629249",
    "endCursor": "2026-12-29T00:23:54.896Z_263461996681236480",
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
etag: W/"7c-0m89XS62RC+CnIQv0uR78u88DIM"
date: Tue, 29 Dec 2026 00:24:04 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T00:24:04.009Z",
  "path": "/inventory/history"
}
```

