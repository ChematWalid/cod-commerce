# PATCH /catalog/products/:id, the sold-out switch of a counted product

Every size is counted, so the stock decides. Needs `catalog.products.edit`.

### Marked sold out by hand (en): 409

```http
PATCH http://127.0.0.1:23100/catalog/products/56?languageCode=en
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
etag: W/"ac-nzRYBJro4K+s8x1L73A4pJGS0pU"
date: Tue, 29 Dec 2026 05:20:16 GMT

{
  "statusCode": 409,
  "code": "catalog.sold-out-from-stock",
  "message": "This product's stock is counted, so its stock decides when it is sold out.",
  "path": "/catalog/products/56"
}
```

### Marked sold out by hand (ar): 409

```http
PATCH http://127.0.0.1:23100/catalog/products/56?languageCode=ar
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
etag: W/"c8-PwnRw/QRJv3725bZeDSQG6qaXAc"
date: Tue, 29 Dec 2026 05:20:16 GMT

{
  "statusCode": 409,
  "code": "catalog.sold-out-from-stock",
  "message": "مخزون هذا المنتج محسوب، لذا يحدد المخزون متى تنفد كميته.",
  "path": "/catalog/products/56"
}
```

### The product is unchanged

```http
GET http://127.0.0.1:23100/catalog/products/56
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b9-c1ZbV0RpsWEPrbNGUJ/uwAihzac"
date: Tue, 29 Dec 2026 05:20:16 GMT

{
  "id": "56",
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
  "createdAt": "2026-12-29T05:20:15.940Z",
  "updatedAt": "2026-12-29T05:20:15.940Z",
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
      "id": "84",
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

