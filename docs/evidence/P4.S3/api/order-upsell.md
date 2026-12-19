# Agent upsell: offer-options, reprice-preview and the switch

`GET /orders/:id/offer-options` (`orders.view`) prices the order as it stands and the quantity tiers above it with the pricing engine, `delta` against the stored total. `POST /orders/:id/reprice-preview` prices any cart for the order's own buyer and delivery, writing nothing. Switching to an option is `POST /orders/:id/edit` with the option's cart and its `total` as `expectedTotal` (D4304).

### Options above one piece: the tier of two and the tier of three that waives delivery

```http
GET http://127.0.0.1:23100/orders/260169900335566848/offer-options
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"121-K5b/ca4noIrD70HYnEs8QDzgcVg"
date: Sat, 19 Dec 2026 22:22:18 GMT

{
  "now": {
    "kind": "now",
    "quantity": 1,
    "total": 3700,
    "delta": 0,
    "closest": false,
    "freeDelivery": false
  },
  "options": [
    {
      "kind": "tier",
      "quantity": 2,
      "total": 6260,
      "delta": 2560,
      "closest": true,
      "freeDelivery": false
    },
    {
      "kind": "tier",
      "quantity": 3,
      "total": 8160,
      "delta": 4460,
      "closest": false,
      "freeDelivery": true
    }
  ]
}
```

### Reprice the cart at three pieces without writing: 200, a preview

```http
POST http://127.0.0.1:23100/orders/260169900335566848/reprice-preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "cart": {
    "lines": [
      {
        "variantId": "69",
        "quantity": 3
      }
    ]
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"10b-aoJ0cadQP6mFK92lOlhRxs7uzz8"
date: Sat, 19 Dec 2026 22:22:18 GMT

{
  "before": {
    "goods": 3200,
    "shipping": 500,
    "discounts": 0,
    "total": 3700
  },
  "after": {
    "goods": 8160,
    "shipping": 0,
    "discounts": 0,
    "total": 8160
  },
  "delta": 4460,
  "drift": 0,
  "lines": [
    {
      "variantId": "69",
      "quantity": 3,
      "unitPrice": 2720,
      "lineTotal": 8160
    }
  ],
  "fields": [
    "items",
    "shipping",
    "total"
  ]
}
```

### Now at two pieces: the options above are the tier of three only

```http
GET http://127.0.0.1:23100/orders/260169900335566848/offer-options
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"c5-w31EZtSJ+ptYX8VJFrano1/TN0E"
date: Sat, 19 Dec 2026 22:22:21 GMT

{
  "now": {
    "kind": "now",
    "quantity": 2,
    "total": 6260,
    "delta": 0,
    "closest": false,
    "freeDelivery": false
  },
  "options": [
    {
      "kind": "tier",
      "quantity": 3,
      "total": 8160,
      "delta": 1900,
      "closest": true,
      "freeDelivery": true
    }
  ]
}
```

### Switch to three pieces: POST /edit with that option's cart and total, 200

```http
POST http://127.0.0.1:23100/orders/260169900335566848/edit
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "69",
      "quantity": 3
    }
  ],
  "client": {
    "name": "Amina Buyer",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "address": "Rue de test 2",
    "deliveryType": "home",
    "note": null
  },
  "expectedTotal": 8160
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"10b-Lp5XS5H7zUegufE4oMqFV6RnYmA"
date: Sat, 19 Dec 2026 22:22:21 GMT

{
  "before": {
    "goods": 5760,
    "shipping": 500,
    "discounts": 0,
    "total": 6260
  },
  "after": {
    "goods": 8160,
    "shipping": 0,
    "discounts": 0,
    "total": 8160
  },
  "delta": 1900,
  "drift": 0,
  "lines": [
    {
      "variantId": "69",
      "quantity": 3,
      "unitPrice": 2720,
      "lineTotal": 8160
    }
  ],
  "fields": [
    "items",
    "shipping",
    "total"
  ]
}
```

