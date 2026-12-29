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
    "53",
    "54"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6b-DqvqKIKBH8dl8bkcnOBERhGjQV4"
date: Tue, 29 Dec 2026 00:55:14 GMT

{
  "changed": [
    {
      "productId": "53",
      "title": "Synthetic gone",
      "allowOutOfStockOrders": false
    }
  ],
  "notSoldOut": [
    "54"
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
    "53"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"67-UgVlB0E20zqkgWOXB0b32v1wTE4"
date: Tue, 29 Dec 2026 00:55:14 GMT

{
  "changed": [
    {
      "productId": "53",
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
    "53",
    "54"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6a-dp31f3plYp4IynEuedDydG+zQL0"
date: Tue, 29 Dec 2026 00:55:15 GMT

{
  "changed": [
    {
      "productId": "53",
      "title": "Synthetic gone",
      "allowOutOfStockOrders": true
    }
  ],
  "notSoldOut": [
    "54"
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
        "53",
        "54"
      ]
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"92-9z0mZ6J+F997nBR/J62FFLSEE68"
date: Tue, 29 Dec 2026 00:55:15 GMT

{
  "data": {
    "stopCatalogSoldOutOrders": {
      "changed": [
        {
          "productId": "53",
          "title": "Synthetic gone",
          "allowOutOfStockOrders": false
        }
      ],
      "notSoldOut": [
        "54"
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
    "53",
    "54"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1e-pswTKHLkAjr/oQjxzTPMei2eTXc"
date: Tue, 29 Dec 2026 00:55:15 GMT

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
    "53"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"22-9y5WvBFPG5jXnpFCnR1T0zA/SeI"
date: Tue, 29 Dec 2026 00:55:15 GMT

{
  "changed": [],
  "notSoldOut": [
    "53"
  ]
}
```

