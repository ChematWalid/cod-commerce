# POST /catalog/sold-out-products/stop-orders and /resume-orders

Answers the sold-out products it changed and the asked ones that are not sold out. An empty list means every sold-out product of the store. Needs `catalog.products.edit`.

### Two asked, one is sold out: some changed, some not

```http
POST http://127.0.0.1:23100/catalog/sold-out-products/stop-orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "productIds": [
    "52",
    "53"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-JqWeeXvmk2Y+veu3XctGIoArLRI"
date: Tue, 29 Dec 2026 00:30:17 GMT

{
  "changed": [
    {
      "productId": "52",
      "title": "Synthetic gone",
      "allowOutOfStockOrders": false
    }
  ],
  "notSoldOut": [
    "53"
  ]
}
```

### Already stopped: still counted as done

```http
POST http://127.0.0.1:23100/catalog/sold-out-products/stop-orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "productIds": [
    "52"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"67-PrOGmn/0lqZsedrO9+UA0RAlZLI"
date: Tue, 29 Dec 2026 00:30:17 GMT

{
  "changed": [
    {
      "productId": "52",
      "title": "Synthetic gone",
      "allowOutOfStockOrders": false
    }
  ],
  "notSoldOut": []
}
```

### Orders resumed for the same two

```http
POST http://127.0.0.1:23100/catalog/sold-out-products/resume-orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "productIds": [
    "52",
    "53"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6a-Y8O2E9arpLPl+4YyDJkPi9VUQqI"
date: Tue, 29 Dec 2026 00:30:18 GMT

{
  "changed": [
    {
      "productId": "52",
      "title": "Synthetic gone",
      "allowOutOfStockOrders": true
    }
  ],
  "notSoldOut": [
    "53"
  ]
}
```

### The same over GraphQL

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "query": "mutation ($input: CatalogSoldOutOrdersInput!) { stopCatalogSoldOutOrders(input: $input) { changed { productId title allowOutOfStockOrders } notSoldOut } }",
  "variables": {
    "input": {
      "productIds": [
        "52",
        "53"
      ]
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"92-gKuyXkjN6QmKiK3IIlfs9MMhdT4"
date: Tue, 29 Dec 2026 00:30:18 GMT

{
  "data": {
    "stopCatalogSoldOutOrders": {
      "changed": [
        {
          "productId": "52",
          "title": "Synthetic gone",
          "allowOutOfStockOrders": false
        }
      ],
      "notSoldOut": [
        "53"
      ]
    }
  }
}
```

### Another business names them: the answer tells nothing about them

```http
POST http://127.0.0.1:23100/catalog/sold-out-products/stop-orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "productIds": [
    "52",
    "53"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1e-pswTKHLkAjr/oQjxzTPMei2eTXc"
date: Tue, 29 Dec 2026 00:30:18 GMT

{
  "changed": [],
  "notSoldOut": []
}
```

### Restocked before the click: nothing changed

```http
POST http://127.0.0.1:23100/catalog/sold-out-products/stop-orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "productIds": [
    "52"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"22-CGFfDYtBQCfOvkzgU48Ij/Fy3IU"
date: Tue, 29 Dec 2026 00:30:18 GMT

{
  "changed": [],
  "notSoldOut": [
    "52"
  ]
}
```

