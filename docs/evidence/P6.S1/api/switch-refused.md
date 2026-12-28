# PATCH /catalog/products/:id, the sold-out switch of a counted product

Every size is counted, so the stock decides. Needs `catalog.products.edit`.

### Marked sold out by hand (en): 409

```http
PATCH http://127.0.0.1:23100/catalog/products/51?languageCode=en
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "settings": {
    "soldOut": true
  }
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"ac-blh+LMU3sZTVgkwlXzK+9pLqJxg"
date: Mon, 28 Dec 2026 15:35:17 GMT

{
  "statusCode": 409,
  "code": "catalog.sold-out-from-stock",
  "message": "This product's stock is counted, so its stock decides when it is sold out.",
  "path": "/catalog/products/51"
}
```

### Marked sold out by hand (ar): 409

```http
PATCH http://127.0.0.1:23100/catalog/products/51?languageCode=ar
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "settings": {
    "soldOut": true
  }
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"c8-kLlnti+vJoebCw1zHX7j9ANGbU4"
date: Mon, 28 Dec 2026 15:35:17 GMT

{
  "statusCode": 409,
  "code": "catalog.sold-out-from-stock",
  "message": "مخزون هذا المنتج محسوب، لذا يحدد المخزون متى تنفد كميته.",
  "path": "/catalog/products/51"
}
```

### The product is unchanged

```http
GET http://127.0.0.1:23100/catalog/products/51
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b9-q2s1U6RZr5/KcusmOE0nz+QJlhU"
date: Mon, 28 Dec 2026 15:35:17 GMT

{
  "id": "51",
  "title": "Synthetic counted switch",
  "slug": "synthetic-counted-switch",
  "description": null,
  "status": "active",
  "type": "physical",
  "oldPrice": null,
  "weight": null,
  "width": null,
  "height": null,
  "length": null,
  "brandId": null,
  "label": null,
  "cardCaption": null,
  "metaTitle": null,
  "metaDescription": null,
  "price": 2500,
  "sku": null,
  "barcode": null,
  "optionGroups": [],
  "createdAt": "2026-12-28T15:35:17.415Z",
  "updatedAt": "2026-12-28T15:35:17.415Z",
  "soldOut": false,
  "countedFromStock": true,
  "tagIds": [],
  "highlightIds": [],
  "collectionIds": [],
  "settings": {
    "nameInDelivery": null,
    "isFragile": false,
    "allowParcelOpening": false,
    "allowOutOfStockOrders": true,
    "soldOut": false,
    "quantityRules": {
      "enabled": false,
      "min": 1,
      "step": 1
    },
    "orderManagerIds": [],
    "customAttributes": []
  },
  "featuredAsset": null,
  "assets": [],
  "variants": [
    {
      "id": "79",
      "name": "Synthetic counted switch",
      "sku": "",
      "price": 2500,
      "oldPrice": null,
      "barcode": null,
      "isHidden": false,
      "optionValues": [],
      "soldOut": false,
      "featuredAsset": null
    }
  ]
}
```

