# POST /offers with a pack as the add-on

A pack can't be an add-on yet, so the offer is refused when it is saved.

### Named by its product: 422

```http
POST http://127.0.0.1:23100/offers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "addon",
  "title": "Add a pack",
  "config": {
    "condition": "any_order",
    "price": {
      "mode": "fixed",
      "value": 1200
    },
    "maxPiecesPerOrder": 1,
    "placement": "order_form"
  },
  "targets": [
    {
      "role": "addon",
      "refType": "product",
      "refId": "6"
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"8f-etwVQA11JZnn8XVrm8X1+5N9aj8"
date: Tue, 29 Dec 2026 02:11:05 GMT

{
  "statusCode": 422,
  "code": "offers.addon-pack-unsupported",
  "message": "A pack can't be an add-on yet. Choose a product instead.",
  "path": "/offers"
}
```

### Named by its variant: 422

```http
POST http://127.0.0.1:23100/offers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "kind": "addon",
  "title": "Add a pack",
  "config": {
    "condition": "any_order",
    "price": {
      "mode": "fixed",
      "value": 1200
    },
    "maxPiecesPerOrder": 1,
    "placement": "order_form"
  },
  "targets": [
    {
      "role": "addon",
      "refType": "variant",
      "refId": "9"
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"8f-etwVQA11JZnn8XVrm8X1+5N9aj8"
date: Tue, 29 Dec 2026 02:11:05 GMT

{
  "statusCode": 422,
  "code": "offers.addon-pack-unsupported",
  "message": "A pack can't be an add-on yet. Choose a product instead.",
  "path": "/offers"
}
```

