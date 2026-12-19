# Edit an order: edit-preview and edit

`POST /orders/:id/edit-preview` and `/edit` take the whole cart, the buyer and the total the agent saw; the server re-prices (ADR 0004) and never trusts a sent price. `edit-preview` writes nothing; `edit` answers 409 `order-total-changed` with the fresh `preview` when `expectedTotal` is not today's total, and applies the edit when it is. `orders.edit`.

### Preview two pieces and a new address: 200, nothing written

```http
POST http://127.0.0.1:23100/orders/260169900335566848/edit-preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "69",
      "quantity": 2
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
  "expectedTotal": 3700
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"10c-bqta2XDs2CTDTtsAflie+vIpCSE"
date: Sat, 19 Dec 2026 22:22:19 GMT

{
  "before": {
    "goods": 3200,
    "shipping": 500,
    "discounts": 0,
    "total": 3700
  },
  "after": {
    "goods": 5760,
    "shipping": 500,
    "discounts": 0,
    "total": 6260
  },
  "delta": 2560,
  "drift": 0,
  "lines": [
    {
      "variantId": "69",
      "quantity": 2,
      "unitPrice": 2880,
      "lineTotal": 5760
    }
  ],
  "fields": [
    "items",
    "address",
    "total"
  ]
}
```

### Edit with the total of the old cart: 409 order-total-changed, nothing written, the fresh preview in the body

```http
POST http://127.0.0.1:23100/orders/260169900335566848/edit
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "69",
      "quantity": 2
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
  "expectedTotal": 3700
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"1d2-uim2pzdhAD86/WRALze5xcnJGWk"
date: Sat, 19 Dec 2026 22:22:19 GMT

{
  "statusCode": 409,
  "code": "order-ops.order-total-changed",
  "message": "The total changed since you checked it. Review the new total and save again.",
  "preview": {
    "before": {
      "goods": 3200,
      "shipping": 500,
      "discounts": 0,
      "total": 3700
    },
    "after": {
      "goods": 5760,
      "shipping": 500,
      "discounts": 0,
      "total": 6260
    },
    "delta": 2560,
    "drift": 0,
    "lines": [
      {
        "variantId": "69",
        "quantity": 2,
        "unitPrice": 2880,
        "lineTotal": 5760
      }
    ],
    "fields": [
      "items",
      "address",
      "total"
    ]
  },
  "path": "/orders/260169900335566848/edit"
}
```

### Edit again with the total it named: 200, the order now holds two pieces at that total

```http
POST http://127.0.0.1:23100/orders/260169900335566848/edit
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lines": [
    {
      "variantId": "69",
      "quantity": 2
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
  "expectedTotal": 6260
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"10c-bqta2XDs2CTDTtsAflie+vIpCSE"
date: Sat, 19 Dec 2026 22:22:19 GMT

{
  "before": {
    "goods": 3200,
    "shipping": 500,
    "discounts": 0,
    "total": 3700
  },
  "after": {
    "goods": 5760,
    "shipping": 500,
    "discounts": 0,
    "total": 6260
  },
  "delta": 2560,
  "drift": 0,
  "lines": [
    {
      "variantId": "69",
      "quantity": 2,
      "unitPrice": 2880,
      "lineTotal": 5760
    }
  ],
  "fields": [
    "items",
    "address",
    "total"
  ]
}
```

