# GET /inventory/history

Every movement, newest first. Needs `inventory.stock.view`; prices also `inventory.buy-prices`; the order is named only to a member who may see it.

### Of one variant

```http
GET http://127.0.0.1:23100/inventory/history?variantId=73
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b24-wMpkGBuedFCspsu+tS4e9wcmdQg"
date: Tue, 29 Dec 2026 05:13:48 GMT

{
  "items": [
    {
      "id": "263534939587215360",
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
      "recordedAt": "2026-12-29T05:13:45.840Z",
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
      "id": "263534939180367872",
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
      "recordedAt": "2026-12-29T05:13:45.743Z",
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
      "id": "263534938773520384",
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
      "recordedAt": "2026-12-29T05:13:45.646Z",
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
      "id": "263534930452021248",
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
      "recordedAt": "2026-12-29T05:13:43.662Z",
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
      "id": "263534927331459072",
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
      "recordedAt": "2026-12-29T05:13:42.918Z",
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
      "id": "263534924500303872",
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
      "recordedAt": "2026-12-29T05:13:42.243Z",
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
      "id": "263534920641544193",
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
      "recordedAt": "2026-12-29T05:13:41.323Z",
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
    "startCursor": "2026-12-29T05:13:45.840Z_263534939587215360",
    "endCursor": "2026-12-29T05:13:41.323Z_263534920641544193",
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
etag: W/"534-prQJ6e6ApbJ2kdG0qkG4+XAJCrE"
date: Tue, 29 Dec 2026 05:13:48 GMT

{
  "items": [
    {
      "id": "263534928497475584",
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
      "recordedAt": "2026-12-29T05:13:43.196Z",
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
      "id": "263534925695680512",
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
      "recordedAt": "2026-12-29T05:13:42.528Z",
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
      "id": "263534923019714560",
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
      "recordedAt": "2026-12-29T05:13:41.890Z",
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
    "startCursor": "2026-12-29T05:13:43.196Z_263534928497475584",
    "endCursor": "2026-12-29T05:13:41.890Z_263534923019714560",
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
etag: W/"3b2-DHuuwcgPXO8EIgltIkuhUT0Bb+M"
date: Tue, 29 Dec 2026 05:13:48 GMT

{
  "items": [
    {
      "id": "263534941252354048",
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
      "recordedAt": "2026-12-29T05:13:46.237Z",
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
      "id": "263534939587215360",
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
      "recordedAt": "2026-12-29T05:13:45.840Z",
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
    "startCursor": "2026-12-29T05:13:46.237Z_263534941252354048",
    "endCursor": "2026-12-29T05:13:45.840Z_263534939587215360",
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

### The next page

```http
GET http://127.0.0.1:23100/inventory/history?limit=2&after=2026-12-29T05:13:45.840Z_263534939587215360
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b2-QQMtGAfMXPbkx0h0Mjiu46EPtpE"
date: Tue, 29 Dec 2026 05:13:48 GMT

{
  "items": [
    {
      "id": "263534939180367872",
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
      "recordedAt": "2026-12-29T05:13:45.743Z",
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
      "id": "263534938773520384",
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
      "recordedAt": "2026-12-29T05:13:45.646Z",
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
    "startCursor": "2026-12-29T05:13:45.743Z_263534939180367872",
    "endCursor": "2026-12-29T05:13:45.646Z_263534938773520384",
    "hasNextPage": true,
    "hasPreviousPage": true
  }
}
```

### Back to the page before

```http
GET http://127.0.0.1:23100/inventory/history?limit=2&before=2026-12-29T05:13:45.743Z_263534939180367872
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b2-DHuuwcgPXO8EIgltIkuhUT0Bb+M"
date: Tue, 29 Dec 2026 05:13:48 GMT

{
  "items": [
    {
      "id": "263534941252354048",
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
      "recordedAt": "2026-12-29T05:13:46.237Z",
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
      "id": "263534939587215360",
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
      "recordedAt": "2026-12-29T05:13:45.840Z",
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
    "startCursor": "2026-12-29T05:13:46.237Z_263534941252354048",
    "endCursor": "2026-12-29T05:13:45.840Z_263534939587215360",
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
etag: W/"3b6-/wj7owQ5wkem6JzThX6yxKoo4Fc"
date: Tue, 29 Dec 2026 05:13:48 GMT

{
  "items": [
    {
      "id": "263534939587215360",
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
      "recordedAt": "2026-12-29T05:13:45.840Z",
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
      "id": "263534927331459072",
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
      "recordedAt": "2026-12-29T05:13:42.918Z",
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
    "startCursor": "2026-12-29T05:13:45.840Z_263534939587215360",
    "endCursor": "2026-12-29T05:13:42.918Z_263534927331459072",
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
date: Tue, 29 Dec 2026 05:13:48 GMT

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
etag: W/"10fd-cpca424wwo9O5MzwIwMUhOpQ0zI"
date: Tue, 29 Dec 2026 05:13:49 GMT

{
  "items": [
    {
      "id": "263534941252354048",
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
      "recordedAt": "2026-12-29T05:13:46.237Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263534939587215360",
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
      "recordedAt": "2026-12-29T05:13:45.840Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263534939180367872",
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
      "recordedAt": "2026-12-29T05:13:45.743Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263534938773520384",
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
      "recordedAt": "2026-12-29T05:13:45.646Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263534930452021248",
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
      "recordedAt": "2026-12-29T05:13:43.662Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263534928497475584",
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
      "recordedAt": "2026-12-29T05:13:43.196Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263534927331459072",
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
      "recordedAt": "2026-12-29T05:13:42.918Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263534925695680512",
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
      "recordedAt": "2026-12-29T05:13:42.528Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263534924500303872",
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
      "recordedAt": "2026-12-29T05:13:42.243Z",
      "quantity": 3,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263534923019714560",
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
      "recordedAt": "2026-12-29T05:13:41.890Z",
      "quantity": 4,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263534920708653056",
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
      "recordedAt": "2026-12-29T05:13:41.339Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263534920641544193",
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
      "recordedAt": "2026-12-29T05:13:41.323Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263534918871547904",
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
      "recordedAt": "2026-12-29T05:13:40.901Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T05:13:46.237Z_263534941252354048",
    "endCursor": "2026-12-29T05:13:40.901Z_263534918871547904",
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
etag: W/"7c-vYS/08EsRE8eJLYYnZz8BSeClPs"
date: Tue, 29 Dec 2026 05:13:50 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T05:13:50.608Z",
  "path": "/inventory/history"
}
```

