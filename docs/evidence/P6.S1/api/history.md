# GET /inventory/history

Every movement, newest first. Needs `inventory.stock.view`; prices also `inventory.buy-prices`; the order is named only to a member who may see it.

### Of one variant

```http
GET http://127.0.0.1:23100/inventory/history?variantId=69
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"a0d-83F7C319PtEQ5El2p0H+kcjZ26A"
date: Mon, 28 Dec 2026 15:28:52 GMT

{
  "items": [
    {
      "id": "263327343785807872",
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
      "recordedAt": "2026-12-28T15:28:51.144Z",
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
      "id": "263327343378960384",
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
      "recordedAt": "2026-12-28T15:28:51.047Z",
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
      "id": "263327342967918592",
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
      "recordedAt": "2026-12-28T15:28:50.949Z",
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
      "id": "263327334742888448",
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
      "recordedAt": "2026-12-28T15:28:48.988Z",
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
      "id": "263327332540878848",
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
      "recordedAt": "2026-12-28T15:28:48.463Z",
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
      "id": "263327330179485696",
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
      "recordedAt": "2026-12-28T15:28:47.900Z",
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
      "id": "263327327050534913",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": "Initial inventory creation (batch)",
      "recordedAt": "2026-12-28T15:28:47.154Z",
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
  "nextCursor": null
}
```

### A page

```http
GET http://127.0.0.1:23100/inventory/history?limit=2
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"333-ABg4kELfQJRorBVkFIyX5qd4dBM"
date: Mon, 28 Dec 2026 15:28:52 GMT

{
  "items": [
    {
      "id": "263327345341894656",
      "storeId": "<STORE_DEMO>",
      "productId": "43",
      "variantId": "71",
      "itemName": "Synthetic scarf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": "Initial inventory creation (batch)",
      "recordedAt": "2026-12-28T15:28:51.515Z",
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
      "id": "263327343785807872",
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
      "recordedAt": "2026-12-28T15:28:51.144Z",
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
  "nextCursor": "2026-12-28T15:28:51.144Z_263327343785807872"
}
```

### The next page

```http
GET http://127.0.0.1:23100/inventory/history?limit=2&cursor=2026-12-28T15:28:51.144Z_263327343785807872
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"314-cISrJtfKTnGvNJfOlm5vVRgUABU"
date: Mon, 28 Dec 2026 15:28:53 GMT

{
  "items": [
    {
      "id": "263327343378960384",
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
      "recordedAt": "2026-12-28T15:28:51.047Z",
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
      "id": "263327342967918592",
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
      "recordedAt": "2026-12-28T15:28:50.949Z",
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
  "nextCursor": "2026-12-28T15:28:50.949Z_263327342967918592"
}
```

### Corrections that took units off

```http
GET http://127.0.0.1:23100/inventory/history?reasons=correction&direction=out
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2ed-qSou1PA0s1M/bL3M4Sfu7l9s//M"
date: Mon, 28 Dec 2026 15:28:53 GMT

{
  "items": [
    {
      "id": "263327343785807872",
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
      "recordedAt": "2026-12-28T15:28:51.144Z",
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
      "id": "263327332540878848",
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
      "recordedAt": "2026-12-28T15:28:48.463Z",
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
  "nextCursor": null
}
```

### Another business names the variant: nothing

```http
GET http://127.0.0.1:23100/inventory/history?variantId=69
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1e-NV5rRkRqQkGQ0U/iZleC/zpJ7mY"
date: Mon, 28 Dec 2026 15:28:53 GMT

{
  "items": [],
  "nextCursor": null
}
```

### A member without inventory.buy-prices: no price, value or count of units without a price

```http
GET http://127.0.0.1:23100/inventory/history
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"d20-/gws+G9k01q2cyLEVslysZt82DY"
date: Mon, 28 Dec 2026 15:28:54 GMT

{
  "items": [
    {
      "id": "263327345341894656",
      "storeId": "<STORE_DEMO>",
      "productId": "43",
      "variantId": "71",
      "itemName": "Synthetic scarf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": "Initial inventory creation (batch)",
      "recordedAt": "2026-12-28T15:28:51.515Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263327343785807872",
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
      "recordedAt": "2026-12-28T15:28:51.144Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263327343378960384",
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
      "recordedAt": "2026-12-28T15:28:51.047Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263327342967918592",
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
      "recordedAt": "2026-12-28T15:28:50.949Z",
      "quantity": 1,
      "member": {
        "id": "5",
        "name": "Orders Member"
      },
      "order": null
    },
    {
      "id": "263327334742888448",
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
      "recordedAt": "2026-12-28T15:28:48.988Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263327332540878848",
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
      "recordedAt": "2026-12-28T15:28:48.463Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263327330179485696",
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
      "recordedAt": "2026-12-28T15:28:47.900Z",
      "quantity": 3,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263327327121838080",
      "storeId": "<STORE_DEMO>",
      "productId": "42",
      "variantId": "70",
      "itemName": "Synthetic cap",
      "itemSku": "",
      "kind": "counted-none",
      "reason": "received",
      "bucket": "shelf",
      "direction": "none",
      "note": "Initial inventory creation (batch)",
      "recordedAt": "2026-12-28T15:28:47.171Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263327327050534913",
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "variantId": "69",
      "itemName": "Synthetic shirt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": "Initial inventory creation (batch)",
      "recordedAt": "2026-12-28T15:28:47.154Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    },
    {
      "id": "263327325221818369",
      "storeId": "<STORE_DEMO>",
      "productId": "44",
      "variantId": "72",
      "itemName": "Synthetic full shelf",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": "Initial inventory creation (batch)",
      "recordedAt": "2026-12-28T15:28:46.718Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": null
      },
      "order": null
    }
  ],
  "nextCursor": null
}
```

### A member without inventory.stock.view: 403

```http
GET http://127.0.0.1:23100/inventory/history
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7c-RRXdmnx8cFvbZBWrUWUTvUkxTLg"
date: Mon, 28 Dec 2026 15:28:55 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T15:28:55.121Z",
  "path": "/inventory/history"
}
```

