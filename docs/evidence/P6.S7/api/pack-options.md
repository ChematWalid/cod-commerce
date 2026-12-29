# GET /catalog/packs/:variantId/options

What a pack allows, for the order forms. Any one of `catalog.products.view`, `orders.create` and `orders.items.edit` opens it, in the active store.

### The owner

```http
GET http://127.0.0.1:23100/catalog/packs/9/options
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"221-jQOakbDJXjYFL0Vb6syysCfZICQ"
date: Tue, 29 Dec 2026 02:11:03 GMT

{
  "positions": [
    {
      "position": 0,
      "productName": "فستان صيفي تجريبي",
      "quantity": 1,
      "choices": [
        {
          "variantId": "10",
          "label": "أسود",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        },
        {
          "variantId": "11",
          "label": "بيج",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        }
      ]
    },
    {
      "position": 1,
      "productName": "وسادة مطرزة تجريبية",
      "quantity": 2,
      "choices": [
        {
          "variantId": "16",
          "label": "أحمر",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        },
        {
          "variantId": "17",
          "label": "بيج",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        }
      ]
    }
  ]
}
```

### A member with orders.items.edit alone of the three

```http
GET http://127.0.0.1:23100/catalog/packs/9/options
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"221-jQOakbDJXjYFL0Vb6syysCfZICQ"
date: Tue, 29 Dec 2026 02:11:04 GMT

{
  "positions": [
    {
      "position": 0,
      "productName": "فستان صيفي تجريبي",
      "quantity": 1,
      "choices": [
        {
          "variantId": "10",
          "label": "أسود",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        },
        {
          "variantId": "11",
          "label": "بيج",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        }
      ]
    },
    {
      "position": 1,
      "productName": "وسادة مطرزة تجريبية",
      "quantity": 2,
      "choices": [
        {
          "variantId": "16",
          "label": "أحمر",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        },
        {
          "variantId": "17",
          "label": "بيج",
          "imagePath": null,
          "soldOut": false,
          "orderable": true
        }
      ]
    }
  ]
}
```

### A member without any of the three: 403

```http
GET http://127.0.0.1:23100/catalog/packs/9/options
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"82-zDNB5MJAE7LAju0g58nov10xSrw"
date: Tue, 29 Dec 2026 02:11:05 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T02:11:05.550Z",
  "path": "/catalog/packs/9/options"
}
```

### Another business: 404

```http
GET http://127.0.0.1:23100/catalog/packs/9/options
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"76-kytR31AWSIifUtBPuGpphYkJjuc"
date: Tue, 29 Dec 2026 02:11:05 GMT

{
  "statusCode": 404,
  "code": "catalog.product-not-found",
  "message": "Product not found.",
  "path": "/catalog/packs/9/options"
}
```

