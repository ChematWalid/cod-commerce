# GET /inventory

The counted products, newest first, with their counted variants inside. Needs `inventory.stock.view`; a price also `inventory.buy-prices` on the product's store. Without `storeIds`: every store where the member may see stock.

### The first page of two

```http
GET http://127.0.0.1:23100/inventory?limit=2
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"278-UcSJwbE3vs0f8YI3yWsHdKMZ7Ck"
date: Mon, 28 Dec 2026 15:28:51 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "44",
      "title": "Synthetic full shelf",
      "variants": [
        {
          "id": "263327325184069632",
          "variantId": "72",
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
      "productId": "42",
      "title": "Synthetic cap",
      "variants": [
        {
          "id": "263327327113449472",
          "variantId": "70",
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
  "nextCursor": "42"
}
```

### The next page

```http
GET http://127.0.0.1:23100/inventory?limit=2&cursor=42
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13e-2rJG1lBozdUDmgPpLk/SbiSorVU"
date: Mon, 28 Dec 2026 15:28:52 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "title": "Synthetic shirt",
      "variants": [
        {
          "id": "263327327012786176",
          "variantId": "69",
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
  "nextCursor": null
}
```

### What is sold out

```http
GET http://127.0.0.1:23100/inventory?status=out
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13c-N6t+wYeweM4XU/yLBKeRcBS/svw"
date: Mon, 28 Dec 2026 15:28:52 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "42",
      "title": "Synthetic cap",
      "variants": [
        {
          "id": "263327327113449472",
          "variantId": "70",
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
  "nextCursor": null
}
```

### Search by a part of the title

```http
GET http://127.0.0.1:23100/inventory?q=SHIRT
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13e-2rJG1lBozdUDmgPpLk/SbiSorVU"
date: Mon, 28 Dec 2026 15:28:52 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "41",
      "title": "Synthetic shirt",
      "variants": [
        {
          "id": "263327327012786176",
          "variantId": "69",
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
  "nextCursor": null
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
date: Mon, 28 Dec 2026 15:28:52 GMT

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
date: Mon, 28 Dec 2026 15:28:52 GMT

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
etag: W/"1e-NV5rRkRqQkGQ0U/iZleC/zpJ7mY"
date: Mon, 28 Dec 2026 15:28:52 GMT

{
  "items": [],
  "nextCursor": null
}
```

### A member without inventory.buy-prices: no price, value or count of units without a price

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"373-ksA2uf748+meBy0TG10MRjp8f/w"
date: Mon, 28 Dec 2026 15:28:54 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "44",
      "title": "Synthetic full shelf",
      "variants": [
        {
          "id": "263327325184069632",
          "variantId": "72",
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
      "productId": "42",
      "title": "Synthetic cap",
      "variants": [
        {
          "id": "263327327113449472",
          "variantId": "70",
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
      "productId": "41",
      "title": "Synthetic shirt",
      "variants": [
        {
          "id": "263327327012786176",
          "variantId": "69",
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
  "nextCursor": null
}
```

### A member without inventory.stock.view: 403

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"74-WZKmfg3w6w4ANyB3u+kqyqRRRVE"
date: Mon, 28 Dec 2026 15:28:55 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T15:28:55.034Z",
  "path": "/inventory"
}
```

