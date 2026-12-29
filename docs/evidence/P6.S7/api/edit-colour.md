# POST /orders/:id/edit-preview and /edit, another colour in a pack

The red cushion becomes a second beige one. What is in an order needs `orders.items.edit`; the total stays.

### A member with orders.edit alone, the preview: 403

```http
POST http://127.0.0.1:23100/orders/<ORDER_EDIT>/edit-preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "9",
      "quantity": 1,
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "17",
          "quantity": 2
        }
      ]
    }
  ],
  "client": {
    "name": "Karim Messaoudi",
    "phone": "+213555060101",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 7400
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"f4-bFHQvT2n7XDPFIrvii+GEI3mjfo"
date: Tue, 29 Dec 2026 02:11:14 GMT

{
  "statusCode": 403,
  "code": "order-ops.edit-permission-required",
  "message": "Your role does not allow all of these changes: an order's products and its other details each need their own permission.",
  "path": "/orders/<ORDER_EDIT>/edit-preview"
}
```

### The same member, the edit: 403

```http
POST http://127.0.0.1:23100/orders/<ORDER_EDIT>/edit
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "9",
      "quantity": 1,
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "17",
          "quantity": 2
        }
      ]
    }
  ],
  "client": {
    "name": "Karim Messaoudi",
    "phone": "+213555060101",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 7400
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"ec-A5Tftz9/aPSYAxc0dBtMMWQSMvw"
date: Tue, 29 Dec 2026 02:11:14 GMT

{
  "statusCode": 403,
  "code": "order-ops.edit-permission-required",
  "message": "Your role does not allow all of these changes: an order's products and its other details each need their own permission.",
  "path": "/orders/<ORDER_EDIT>/edit"
}
```

### The owner's preview: the products change, the total does not

```http
POST http://127.0.0.1:23100/orders/<ORDER_EDIT>/edit-preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "9",
      "quantity": 1,
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "17",
          "quantity": 2
        }
      ]
    }
  ],
  "client": {
    "name": "Karim Messaoudi",
    "phone": "+213555060101",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 7400
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"143-Ig6g0YKsy+wtltP08vA3lMTB4oQ"
date: Tue, 29 Dec 2026 02:11:14 GMT

{
  "before": {
    "goods": 6900,
    "shipping": 500,
    "discounts": 0,
    "total": 7400
  },
  "after": {
    "goods": 6900,
    "shipping": 500,
    "discounts": 0,
    "total": 7400
  },
  "delta": 0,
  "drift": 0,
  "lines": [
    {
      "variantId": "9",
      "quantity": 1,
      "unitPrice": 6900,
      "lineTotal": 6900,
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "17",
          "quantity": 2
        }
      ]
    }
  ],
  "fields": [
    "items"
  ]
}
```

### Saved

```http
POST http://127.0.0.1:23100/orders/<ORDER_EDIT>/edit
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "9",
      "quantity": 1,
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "17",
          "quantity": 2
        }
      ]
    }
  ],
  "client": {
    "name": "Karim Messaoudi",
    "phone": "+213555060101",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 7400
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"143-Ig6g0YKsy+wtltP08vA3lMTB4oQ"
date: Tue, 29 Dec 2026 02:11:15 GMT

{
  "before": {
    "goods": 6900,
    "shipping": 500,
    "discounts": 0,
    "total": 7400
  },
  "after": {
    "goods": 6900,
    "shipping": 500,
    "discounts": 0,
    "total": 7400
  },
  "delta": 0,
  "drift": 0,
  "lines": [
    {
      "variantId": "9",
      "quantity": 1,
      "unitPrice": 6900,
      "lineTotal": 6900,
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "17",
          "quantity": 2
        }
      ]
    }
  ],
  "fields": [
    "items"
  ]
}
```

