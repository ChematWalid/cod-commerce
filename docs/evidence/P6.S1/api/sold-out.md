# GET /catalog/products/:id, sold out follows stock

The same product is read before its last unit is ordered, after, and after that order is cancelled. Needs `catalog.products.view`.

### One unit left: not sold out

```http
GET http://127.0.0.1:23100/catalog/products/47
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3aa-zpa48zZDJ7xv9ce/fr1rUoZqZmQ"
date: Tue, 29 Dec 2026 00:30:10 GMT

{
  "id": "47",
  "title": "Synthetic last unit",
  "slug": "synthetic-last-unit",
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
  "createdAt": "2026-12-29T00:30:10.140Z",
  "updatedAt": "2026-12-29T00:30:10.140Z",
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
      "id": "75",
      "name": "Synthetic last unit",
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

### A member orders the last unit

```http
POST http://127.0.0.1:23100/orders
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 1cd5d438-8a90-4742-9638-b85ef6da0abe

{
  "storeId": "<STORE_DEMO>",
  "orderClient": {
    "name": "Synthetic Buyer",
    "phone": "+213555030001",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home"
  },
  "orderItems": [
    {
      "variantId": "75",
      "quantity": 1
    }
  ],
  "expectedTotal": 3000
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"48-X8RPu7If/SEIh4jnqmToF40LmUs"
date: Tue, 29 Dec 2026 00:30:11 GMT

{
  "id": "263463574280605696",
  "orderNumber": "#00000002",
  "status": "pending"
}
```

### The same product is sold out

```http
GET http://127.0.0.1:23100/catalog/products/47
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3a8-JDUJ0P1Wv+v9RkCShCb1j6aUTnk"
date: Tue, 29 Dec 2026 00:30:11 GMT

{
  "id": "47",
  "title": "Synthetic last unit",
  "slug": "synthetic-last-unit",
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
  "createdAt": "2026-12-29T00:30:10.140Z",
  "updatedAt": "2026-12-29T00:30:10.140Z",
  "soldOut": true,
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
      "id": "75",
      "name": "Synthetic last unit",
      "sku": "",
      "price": 2500,
      "oldPrice": null,
      "barcode": null,
      "isHidden": false,
      "optionValues": [],
      "soldOut": true,
      "featuredAsset": null
    }
  ]
}
```

### The order is cancelled

```http
POST http://127.0.0.1:23100/orders/cancel/263463574280605696
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"fe-9R+FElijcSBp+o/TmxCCZE5BR50"
date: Tue, 29 Dec 2026 00:30:11 GMT

{
  "id": "263463574280605696",
  "orderNumber": "#00000002",
  "storeId": "<STORE_DEMO>",
  "status": "canceled",
  "customStatus": null,
  "statusSince": "2026-12-29T00:30:11.358Z",
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### The product has something to sell again

```http
GET http://127.0.0.1:23100/catalog/products/47
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3aa-zpa48zZDJ7xv9ce/fr1rUoZqZmQ"
date: Tue, 29 Dec 2026 00:30:11 GMT

{
  "id": "47",
  "title": "Synthetic last unit",
  "slug": "synthetic-last-unit",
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
  "createdAt": "2026-12-29T00:30:10.140Z",
  "updatedAt": "2026-12-29T00:30:10.140Z",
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
      "id": "75",
      "name": "Synthetic last unit",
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

### Another business names the product: 404

```http
GET http://127.0.0.1:23100/catalog/products/47
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"72-RgNfyOSG3p2YWxhcfd/DyChqdvg"
date: Tue, 29 Dec 2026 00:30:11 GMT

{
  "statusCode": 404,
  "code": "catalog.product-not-found",
  "message": "Product not found.",
  "path": "/catalog/products/47"
}
```

