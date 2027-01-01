# GET /inventory/history

Every movement, newest first. Needs `inventory.stock.view`; prices also `inventory.buy-prices`; the order is named only to a member who may see it.

### Of one variant

```http
GET http://127.0.0.1:23100/inventory/history?variantId=73
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b24-fDqzp85blb/g9fdDBSbBTvFFMjE"
date: Fri, 01 Jan 2027 12:46:31 GMT

{
  "items": [
    {
      "id": "264736036247048192",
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
      "recordedAt": "2027-01-01T12:46:29.599Z",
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
      "id": "264736035882143744",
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
      "recordedAt": "2027-01-01T12:46:29.512Z",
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
      "id": "264736035521433600",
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
      "recordedAt": "2027-01-01T12:46:29.426Z",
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
      "id": "264736028495974400",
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
      "recordedAt": "2027-01-01T12:46:27.751Z",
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
      "id": "264736026050695168",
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
      "recordedAt": "2027-01-01T12:46:27.168Z",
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
      "id": "264736023794159616",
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
      "recordedAt": "2027-01-01T12:46:26.630Z",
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
      "id": "264736020761677825",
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
      "recordedAt": "2027-01-01T12:46:25.907Z",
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
    "startCursor": "2027-01-01T12:46:29.599Z_264736036247048192",
    "endCursor": "2027-01-01T12:46:25.907Z_264736020761677825",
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
etag: W/"534-6EYmDG9dFlg49RSWH33ob6p17L8"
date: Fri, 01 Jan 2027 12:46:31 GMT

{
  "items": [
    {
      "id": "264736026969247744",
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
      "recordedAt": "2027-01-01T12:46:27.387Z",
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
      "id": "264736024666574848",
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
      "recordedAt": "2027-01-01T12:46:26.838Z",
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
      "id": "264736022540062720",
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
      "recordedAt": "2027-01-01T12:46:26.331Z",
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
    "startCursor": "2027-01-01T12:46:27.387Z_264736026969247744",
    "endCursor": "2027-01-01T12:46:26.331Z_264736022540062720",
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
etag: W/"3b2-iXtlLcFGAzKA/OPGB0rN2lm3ALM"
date: Fri, 01 Jan 2027 12:46:31 GMT

{
  "items": [
    {
      "id": "264736037597614081",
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
      "recordedAt": "2027-01-01T12:46:29.921Z",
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
      "id": "264736036247048192",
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
      "recordedAt": "2027-01-01T12:46:29.599Z",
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
    "startCursor": "2027-01-01T12:46:29.921Z_264736037597614081",
    "endCursor": "2027-01-01T12:46:29.599Z_264736036247048192",
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

### The next page

```http
GET http://127.0.0.1:23100/inventory/history?limit=2&after=2027-01-01T12:46:29.599Z_264736036247048192
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b2-sXjs0ULIiWleUE38a+W00EFpb2w"
date: Fri, 01 Jan 2027 12:46:31 GMT

{
  "items": [
    {
      "id": "264736035882143744",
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
      "recordedAt": "2027-01-01T12:46:29.512Z",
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
      "id": "264736035521433600",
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
      "recordedAt": "2027-01-01T12:46:29.426Z",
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
    "startCursor": "2027-01-01T12:46:29.512Z_264736035882143744",
    "endCursor": "2027-01-01T12:46:29.426Z_264736035521433600",
    "hasNextPage": true,
    "hasPreviousPage": true
  }
}
```

### Back to the page before

```http
GET http://127.0.0.1:23100/inventory/history?limit=2&before=2027-01-01T12:46:29.512Z_264736035882143744
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b2-iXtlLcFGAzKA/OPGB0rN2lm3ALM"
date: Fri, 01 Jan 2027 12:46:31 GMT

{
  "items": [
    {
      "id": "264736037597614081",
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
      "recordedAt": "2027-01-01T12:46:29.921Z",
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
      "id": "264736036247048192",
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
      "recordedAt": "2027-01-01T12:46:29.599Z",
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
    "startCursor": "2027-01-01T12:46:29.921Z_264736037597614081",
    "endCursor": "2027-01-01T12:46:29.599Z_264736036247048192",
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
etag: W/"3b6-1zUE9NXFd8qILq9FP9W85wtYAgE"
date: Fri, 01 Jan 2027 12:46:31 GMT

{
  "items": [
    {
      "id": "264736036247048192",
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
      "recordedAt": "2027-01-01T12:46:29.599Z",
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
      "id": "264736026050695168",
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
      "recordedAt": "2027-01-01T12:46:27.168Z",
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
    "startCursor": "2027-01-01T12:46:29.599Z_264736036247048192",
    "endCursor": "2027-01-01T12:46:27.168Z_264736026050695168",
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
date: Fri, 01 Jan 2027 12:46:31 GMT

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
etag: W/"10fd-nfavXyLUikD3Tpg1DPlY4WGB6+Q"
date: Fri, 01 Jan 2027 12:46:32 GMT

{
  "items": [
    {
      "id": "264736037597614081",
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
      "recordedAt": "2027-01-01T12:46:29.921Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "264736036247048192",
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
      "recordedAt": "2027-01-01T12:46:29.599Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "264736035882143744",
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
      "recordedAt": "2027-01-01T12:46:29.512Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "264736035521433600",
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
      "recordedAt": "2027-01-01T12:46:29.426Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "264736028495974400",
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
      "recordedAt": "2027-01-01T12:46:27.751Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "264736026969247744",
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
      "recordedAt": "2027-01-01T12:46:27.387Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "264736026050695168",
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
      "recordedAt": "2027-01-01T12:46:27.168Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "264736024666574848",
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
      "recordedAt": "2027-01-01T12:46:26.838Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "264736023794159616",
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
      "recordedAt": "2027-01-01T12:46:26.630Z",
      "quantity": 3,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "264736022540062720",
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
      "recordedAt": "2027-01-01T12:46:26.331Z",
      "quantity": 4,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "264736020820398080",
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
      "recordedAt": "2027-01-01T12:46:25.921Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "264736020761677825",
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
      "recordedAt": "2027-01-01T12:46:25.907Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "264736019478220800",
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
      "recordedAt": "2027-01-01T12:46:25.601Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    }
  ],
  "pageInfo": {
    "startCursor": "2027-01-01T12:46:29.921Z_264736037597614081",
    "endCursor": "2027-01-01T12:46:25.601Z_264736019478220800",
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
etag: W/"7c-GIzUfQVoeuNc89hIwRphAK8rUOI"
date: Fri, 01 Jan 2027 12:46:33 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T12:46:33.529Z",
  "path": "/inventory/history"
}
```

