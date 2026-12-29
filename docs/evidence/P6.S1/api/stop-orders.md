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
    "57",
    "58"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-rsU8rHF8Rpd3+ZsRge9Zvq4H5UU"
date: Tue, 29 Dec 2026 05:20:17 GMT

{
  "changed": [
    {
      "productId": "57",
      "title": "Synthetic gone",
      "allowOutOfStockOrders": false
    }
  ],
  "notSoldOut": [
    "58"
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
    "57"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"67-ehe01VstU/WxhLPes4va4+g87Vs"
date: Tue, 29 Dec 2026 05:20:17 GMT

{
  "changed": [
    {
      "productId": "57",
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
    "57",
    "58"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6a-SqmVsL/Jl7WqkdCnw9UxfkftiS8"
date: Tue, 29 Dec 2026 05:20:17 GMT

{
  "changed": [
    {
      "productId": "57",
      "title": "Synthetic gone",
      "allowOutOfStockOrders": true
    }
  ],
  "notSoldOut": [
    "58"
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
        "57",
        "58"
      ]
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"92-V14LhGWZDErWQTsDU+CVys2iafc"
date: Tue, 29 Dec 2026 05:20:17 GMT

{
  "data": {
    "stopCatalogSoldOutOrders": {
      "changed": [
        {
          "productId": "57",
          "title": "Synthetic gone",
          "allowOutOfStockOrders": false
        }
      ],
      "notSoldOut": [
        "58"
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
    "57",
    "58"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1e-pswTKHLkAjr/oQjxzTPMei2eTXc"
date: Tue, 29 Dec 2026 05:20:17 GMT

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
    "57"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"22-cxBwbX8gHU9DtwT8xxm+BDgp/rw"
date: Tue, 29 Dec 2026 05:20:17 GMT

{
  "changed": [],
  "notSoldOut": [
    "57"
  ]
}
```

