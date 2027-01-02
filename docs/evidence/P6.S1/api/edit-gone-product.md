# POST /orders/:id/edit-preview and /edit, a product no longer sold

The coat of this order was taken off sale after it was placed. It stays at the price agreed, no more of it is added, and it can be taken out.

### Another phone, the preview: same total, and no price of today to compare with

```http
POST http://127.0.0.1:23100/orders/<ORDER_GONE_API>/edit-preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "116",
      "quantity": 1
    },
    {
      "variantId": "117",
      "quantity": 1
    }
  ],
  "client": {
    "name": "Synthetic Third",
    "phone": "+213555040005",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 2800
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"128-NvIAvYYolSgDvc9hHvuumY0jEUM"
date: Sat, 02 Jan 2027 11:27:13 GMT

{
  "before": null,
  "after": {
    "goods": 2300,
    "shipping": 500,
    "discounts": 0,
    "total": 2800
  },
  "delta": 0,
  "drift": null,
  "lines": [
    {
      "variantId": "116",
      "quantity": 1,
      "unitPrice": 1500,
      "lineTotal": 1500,
      "contents": null
    },
    {
      "variantId": "117",
      "quantity": 1,
      "unitPrice": 800,
      "lineTotal": 800,
      "contents": null
    }
  ],
  "fields": [
    "phone"
  ]
}
```

### Saved: the coat is kept

```http
POST http://127.0.0.1:23100/orders/<ORDER_GONE_API>/edit
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "116",
      "quantity": 1
    },
    {
      "variantId": "117",
      "quantity": 1
    }
  ],
  "client": {
    "name": "Synthetic Third",
    "phone": "+213555040005",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 2800
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"128-NvIAvYYolSgDvc9hHvuumY0jEUM"
date: Sat, 02 Jan 2027 11:27:14 GMT

{
  "before": null,
  "after": {
    "goods": 2300,
    "shipping": 500,
    "discounts": 0,
    "total": 2800
  },
  "delta": 0,
  "drift": null,
  "lines": [
    {
      "variantId": "116",
      "quantity": 1,
      "unitPrice": 1500,
      "lineTotal": 1500,
      "contents": null
    },
    {
      "variantId": "117",
      "quantity": 1,
      "unitPrice": 800,
      "lineTotal": 800,
      "contents": null
    }
  ],
  "fields": [
    "phone"
  ]
}
```

### One more coat: 422

```http
POST http://127.0.0.1:23100/orders/<ORDER_GONE_API>/edit-preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "116",
      "quantity": 2
    },
    {
      "variantId": "117",
      "quantity": 1
    }
  ],
  "client": {
    "name": "Synthetic Third",
    "phone": "+213555040005",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 2800
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"ea-RuVlYIxvRl+DbOJwCqM23viZnsQ"
date: Sat, 02 Jan 2027 11:27:14 GMT

{
  "statusCode": 422,
  "code": "order-ops.edit-variant-unavailable",
  "message": "Some products of this order are unavailable now.",
  "lineProblems": [
    {
      "variantId": "116",
      "reason": "not-available"
    }
  ],
  "path": "/orders/<ORDER_GONE_API>/edit-preview"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/orders/<ORDER_GONE_API>/edit
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "117",
      "quantity": 1
    }
  ],
  "client": {
    "name": "Synthetic Third",
    "phone": "+213555040005",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 1300
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7b-eH0qH2tQ2EI+YabmiPFgjhue3Us"
date: Sat, 02 Jan 2027 11:27:14 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ORDER_GONE_API>/edit"
}
```

### The coat is taken out

```http
POST http://127.0.0.1:23100/orders/<ORDER_GONE_API>/edit
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "117",
      "quantity": 1
    }
  ],
  "client": {
    "name": "Synthetic Third",
    "phone": "+213555040005",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 1300
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"e0-facZ3ObHczI4a8pbuYdsl1f0TyI"
date: Sat, 02 Jan 2027 11:27:14 GMT

{
  "before": null,
  "after": {
    "goods": 800,
    "shipping": 500,
    "discounts": 0,
    "total": 1300
  },
  "delta": -1500,
  "drift": null,
  "lines": [
    {
      "variantId": "117",
      "quantity": 1,
      "unitPrice": 800,
      "lineTotal": 800,
      "contents": null
    }
  ],
  "fields": [
    "items",
    "total"
  ]
}
```

