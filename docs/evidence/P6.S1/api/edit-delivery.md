# POST /orders/:id/edit-preview and /edit, a place without a delivery price

The store stops delivering to Oran (31), then to Algiers (16), where this order goes. A new place is refused; the same place keeps the price agreed.

### Oran, the preview: 422

```http
POST http://127.0.0.1:23100/orders/<ORDER_GONE_API>/edit-preview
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
    "wilayaCode": "31",
    "communeOns": "3101",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 1300
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"a3-DgkIjysGIw2MDPsL3toJ05eHa0I"
date: Sat, 02 Jan 2027 11:27:14 GMT

{
  "statusCode": 422,
  "code": "order-ops.delivery-unavailable",
  "message": "The store does not deliver to this commune.",
  "path": "/orders/<ORDER_GONE_API>/edit-preview"
}
```

### Oran, the edit: 422, nothing is written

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
    "wilayaCode": "31",
    "communeOns": "3101",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 1300
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"9b-RwgOuqoZwAXcNNP9eT7W05xt+WE"
date: Sat, 02 Jan 2027 11:27:14 GMT

{
  "statusCode": 422,
  "code": "order-ops.delivery-unavailable",
  "message": "The store does not deliver to this commune.",
  "path": "/orders/<ORDER_GONE_API>/edit"
}
```

### Algiers switched off, another phone: the same total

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
    "phone": "+213555040007",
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
etag: W/"104-biu7vATiLyyx0bECuBFKnOR+pxg"
date: Sat, 02 Jan 2027 11:27:15 GMT

{
  "before": {
    "goods": 800,
    "shipping": 500,
    "discounts": 0,
    "total": 1300
  },
  "after": {
    "goods": 800,
    "shipping": 500,
    "discounts": 0,
    "total": 1300
  },
  "delta": 0,
  "drift": 0,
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
    "phone"
  ]
}
```

