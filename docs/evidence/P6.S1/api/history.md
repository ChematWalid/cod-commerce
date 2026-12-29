# GET /inventory/history

Every movement, newest first. Needs `inventory.stock.view`; prices also `inventory.buy-prices`; the order is named only to a member who may see it.

### Of one variant

```http
GET http://127.0.0.1:23100/inventory/history?variantId=69
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b24-bX8zXb42jE577hJ739Y84l+oiIQ"
date: Tue, 29 Dec 2026 00:49:33 GMT

{
  "items": [
    {
      "id": "263468438704361472",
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
      "recordedAt": "2026-12-29T00:49:30.794Z",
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
      "id": "263468438230405120",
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
      "recordedAt": "2026-12-29T00:49:30.681Z",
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
      "id": "263468437701922816",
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
      "recordedAt": "2026-12-29T00:49:30.555Z",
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
      "id": "263468428193435648",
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
      "recordedAt": "2026-12-29T00:49:28.288Z",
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
      "id": "263468424779272192",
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
      "recordedAt": "2026-12-29T00:49:27.474Z",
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
      "id": "263468421730013184",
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
      "recordedAt": "2026-12-29T00:49:26.747Z",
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
      "id": "263468417166610432",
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
      "recordedAt": "2026-12-29T00:49:25.659Z",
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
    "startCursor": "2026-12-29T00:49:30.794Z_263468438704361472",
    "endCursor": "2026-12-29T00:49:25.659Z_263468417166610432",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Of goods that were already paid for

```http
GET http://127.0.0.1:23100/inventory/history?variantId=72
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"534-3mSgJSFeTh1oCa4vnL7dYFIXrQc"
date: Tue, 29 Dec 2026 00:49:33 GMT

{
  "items": [
    {
      "id": "263468426012397568",
      "storeId": "<STORE_DEMO>",
      "productId": "44",
      "variantId": "72",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:49:27.768Z",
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
      "id": "263468422958944256",
      "storeId": "<STORE_DEMO>",
      "productId": "44",
      "variantId": "72",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:49:27.040Z",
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
      "id": "263468419901296641",
      "storeId": "<STORE_DEMO>",
      "productId": "44",
      "variantId": "72",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:49:26.311Z",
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
    "startCursor": "2026-12-29T00:49:27.768Z_263468426012397568",
    "endCursor": "2026-12-29T00:49:26.311Z_263468419901296641",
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
etag: W/"3b2-2TqWvPszODMss6NL/koQrCwzifE"
date: Tue, 29 Dec 2026 00:49:33 GMT

{
  "items": [
    {
      "id": "263468440499523585",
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
      "recordedAt": "2026-12-29T00:49:31.222Z",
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
      "id": "263468438704361472",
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
      "recordedAt": "2026-12-29T00:49:30.794Z",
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
    "startCursor": "2026-12-29T00:49:31.222Z_263468440499523585",
    "endCursor": "2026-12-29T00:49:30.794Z_263468438704361472",
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

### The next page

```http
GET http://127.0.0.1:23100/inventory/history?limit=2&after=2026-12-29T00:49:30.794Z_263468438704361472
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b2-zoPlFiNb4zlD2Ot/tJT2+AsP+5g"
date: Tue, 29 Dec 2026 00:49:33 GMT

{
  "items": [
    {
      "id": "263468438230405120",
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
      "recordedAt": "2026-12-29T00:49:30.681Z",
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
      "id": "263468437701922816",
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
      "recordedAt": "2026-12-29T00:49:30.555Z",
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
    "startCursor": "2026-12-29T00:49:30.681Z_263468438230405120",
    "endCursor": "2026-12-29T00:49:30.555Z_263468437701922816",
    "hasNextPage": true,
    "hasPreviousPage": true
  }
}
```

### Back to the page before

```http
GET http://127.0.0.1:23100/inventory/history?limit=2&before=2026-12-29T00:49:30.681Z_263468438230405120
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b2-2TqWvPszODMss6NL/koQrCwzifE"
date: Tue, 29 Dec 2026 00:49:33 GMT

{
  "items": [
    {
      "id": "263468440499523585",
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
      "recordedAt": "2026-12-29T00:49:31.222Z",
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
      "id": "263468438704361472",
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
      "recordedAt": "2026-12-29T00:49:30.794Z",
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
    "startCursor": "2026-12-29T00:49:31.222Z_263468440499523585",
    "endCursor": "2026-12-29T00:49:30.794Z_263468438704361472",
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
etag: W/"3b6-lt8rJoYiL3TjHw5CJryvCqXL1KM"
date: Tue, 29 Dec 2026 00:49:33 GMT

{
  "items": [
    {
      "id": "263468438704361472",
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
      "recordedAt": "2026-12-29T00:49:30.794Z",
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
      "id": "263468424779272192",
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
      "recordedAt": "2026-12-29T00:49:27.474Z",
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
    "startCursor": "2026-12-29T00:49:30.794Z_263468438704361472",
    "endCursor": "2026-12-29T00:49:27.474Z_263468424779272192",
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
date: Tue, 29 Dec 2026 00:49:33 GMT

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
etag: W/"10fd-+Aku0sWWBt0xtSvCHrDtUx7x5uc"
date: Tue, 29 Dec 2026 00:49:34 GMT

{
  "items": [
    {
      "id": "263468440499523585",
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
      "recordedAt": "2026-12-29T00:49:31.222Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263468438704361472",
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
      "recordedAt": "2026-12-29T00:49:30.794Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263468438230405120",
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
      "recordedAt": "2026-12-29T00:49:30.681Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263468437701922816",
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
      "recordedAt": "2026-12-29T00:49:30.555Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263468428193435648",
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
      "recordedAt": "2026-12-29T00:49:28.288Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263468426012397568",
      "storeId": "<STORE_DEMO>",
      "productId": "44",
      "variantId": "72",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:49:27.768Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263468424779272192",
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
      "recordedAt": "2026-12-29T00:49:27.474Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263468422958944256",
      "storeId": "<STORE_DEMO>",
      "productId": "44",
      "variantId": "72",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:49:27.040Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263468421730013184",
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
      "recordedAt": "2026-12-29T00:49:26.747Z",
      "quantity": 3,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263468419901296641",
      "storeId": "<STORE_DEMO>",
      "productId": "44",
      "variantId": "72",
      "itemName": "Synthetic owned goods",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:49:26.311Z",
      "quantity": 4,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263468417267273728",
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
      "recordedAt": "2026-12-29T00:49:25.683Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263468417166610432",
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
      "recordedAt": "2026-12-29T00:49:25.659Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263468415216259072",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "variantId": "73",
      "itemName": "Synthetic full shelf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T00:49:25.194Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T00:49:31.222Z_263468440499523585",
    "endCursor": "2026-12-29T00:49:25.194Z_263468415216259072",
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
etag: W/"7c-EmF+E4ATuSP58pz8VL9hPK3lBDM"
date: Tue, 29 Dec 2026 00:49:35 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T00:49:35.929Z",
  "path": "/inventory/history"
}
```

