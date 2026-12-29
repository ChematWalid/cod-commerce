# GET /catalog/products/:id, sold out follows stock

The same product is read before its last unit is ordered, after, and after that order is cancelled. Needs `catalog.products.view`.

### One unit left: not sold out

```http
GET http://127.0.0.1:23100/catalog/products/48
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3aa-5j25osIyffDu53Hu9XstZ1JmeNQ"
date: Tue, 29 Dec 2026 00:55:07 GMT

{
  "id": "48",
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
  "createdAt": "2026-12-29T00:55:07.005Z",
  "updatedAt": "2026-12-29T00:55:07.005Z",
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
      "id": "76",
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
Idempotency-Key: e77bb307-b5b5-48d2-aab2-0acb3db66a6c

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
      "variantId": "76",
      "quantity": 1
    }
  ],
  "expectedTotal": 3000
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"48-WN6f6CFS4RCan3v1WHbeehNPqNc"
date: Tue, 29 Dec 2026 00:55:07 GMT

{
  "id": "263469852352581632",
  "orderNumber": "#00000002",
  "status": "pending"
}
```

### The same product is sold out

```http
GET http://127.0.0.1:23100/catalog/products/48
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3a8-kHK6HF5EaTHypTs/TGku2gKI0Ls"
date: Tue, 29 Dec 2026 00:55:08 GMT

{
  "id": "48",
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
  "createdAt": "2026-12-29T00:55:07.005Z",
  "updatedAt": "2026-12-29T00:55:07.005Z",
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
      "id": "76",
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
POST http://127.0.0.1:23100/orders/cancel/263469852352581632
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"fe-QZCyGK60KuDx+SwHAuvkmhWz7aI"
date: Tue, 29 Dec 2026 00:55:08 GMT

{
  "id": "263469852352581632",
  "orderNumber": "#00000002",
  "storeId": "<STORE_DEMO>",
  "status": "canceled",
  "customStatus": null,
  "statusSince": "2026-12-29T00:55:08.254Z",
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### The product has something to sell again

```http
GET http://127.0.0.1:23100/catalog/products/48
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3aa-5j25osIyffDu53Hu9XstZ1JmeNQ"
date: Tue, 29 Dec 2026 00:55:08 GMT

{
  "id": "48",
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
  "createdAt": "2026-12-29T00:55:07.005Z",
  "updatedAt": "2026-12-29T00:55:07.005Z",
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
      "id": "76",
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
GET http://127.0.0.1:23100/catalog/products/48
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"72-CPFNKl1qV0ePySZqORcz+SsCpc8"
date: Tue, 29 Dec 2026 00:55:08 GMT

{
  "statusCode": 404,
  "code": "catalog.product-not-found",
  "message": "Product not found.",
  "path": "/catalog/products/48"
}
```

