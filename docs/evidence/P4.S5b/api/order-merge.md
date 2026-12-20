# Merge duplicate orders: POST /orders/:id/merge

`POST /orders/:id/merge` (D4807) takes the public id of a pending order flagged as a duplicate and merges it with its oldest pending twin the caller reaches (same store, phone and a shared variant, within the duplicate window): the older order is kept, takes both orders' lines and is re-priced by the server (ADR 0004); the other is cancelled by the system (reason group `merged`, no reason policy) and both timelines get a link row. No body, no `Idempotency-Key`: a double click is refused, not repeated. `orders.edit` and `orders.cancel` on the order's store. The buyer here is one made-up phone, `0555123405`.

### The list before: both orders of the pair are flagged duplicates (newest first)

```http
GET http://127.0.0.1:23100/orders?tab=all&q=0555123405
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"641-rhS8w8A1RxJ+YtoHliehFncziIA"
date: Sun, 20 Dec 2026 02:12:09 GMT

{
  "items": [
    {
      "id": "260227743428382720",
      "orderId": "10",
      "orderNumber": "#00000010",
      "storeId": "<STORE_DEMO>",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": true,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555123405",
      "customerName": "Amina Buyer",
      "itemCount": 2,
      "total": 6900,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-20T02:12:08.300Z",
      "statusSince": "2026-12-20T02:12:08.300Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 1,
      "address": "Rue de test 1"
    },
    {
      "id": "260227734033141760",
      "orderId": "9",
      "orderNumber": "#00000009",
      "storeId": "<STORE_DEMO>",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": true,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555123405",
      "customerName": "Amina Buyer",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-20T02:12:06.145Z",
      "statusSince": "2026-12-20T02:12:06.145Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Rue de test 1"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTIwVDAyOjEyOjA4LjMwMDAwMFoiLCIyNjAyMjc3NDM0MjgzODI3MjAiXQ",
    "endCursor": "WyIyMDI2LTEyLTIwVDAyOjEyOjA2LjE0NTAwMFoiLCIyNjAyMjc3MzQwMzMxNDE3NjAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### The older order: one piece

```http
GET http://127.0.0.1:23100/orders/260227734033141760/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4cd-E6pQDt9E4iNLXxe57Sjehyzxhyo"
date: Sun, 20 Dec 2026 02:12:09 GMT

{
  "id": "260227734033141760",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000009",
  "createdAt": "2026-12-20T02:12:06.145Z",
  "status": "pending",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "pills": {
    "delivery": "not_shipped",
    "payment": "pending"
  },
  "items": [
    {
      "variantId": "69",
      "productId": "41",
      "name": "قميص كتان للدفع عند الاستلام - صغير",
      "sku": "EV4B-AR-SHIRT-1",
      "quantity": 1,
      "unitPrice": 3200,
      "lineTotal": 3200,
      "originalUnitPrice": 3200,
      "kind": "cart"
    }
  ],
  "totals": {
    "subtotal": 3200,
    "shipping": 500,
    "shippingPriceSource": "quote",
    "discountTotal": 0,
    "total": 3700,
    "itemCount": 1
  },
  "discounts": [],
  "buyer": {
    "name": "Amina Buyer",
    "phone": "+213555123405",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "Rue de test 1",
    "deliveryType": "home",
    "note": null
  },
  "assigneeId": null,
  "source": {
    "channel": "storefront",
    "source": "storefront",
    "attribution": null
  },
  "customFields": {
    "values": {},
    "missingFields": []
  },
  "people": [],
  "allowedActions": [
    "confirm",
    "cancel",
    "schedule",
    "set_custom_status",
    "mark_spam",
    "trust_device",
    "duplicate",
    "edit",
    "discount"
  ],
  "editable": true,
  "editReach": "all",
  "capabilities": {
    "ban": false
  }
}
```

### The newer order: two pieces

```http
GET http://127.0.0.1:23100/orders/260227743428382720/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4cd-0xgLuCE4K12MTRTjAmrAxQaWhw4"
date: Sun, 20 Dec 2026 02:12:09 GMT

{
  "id": "260227743428382720",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000010",
  "createdAt": "2026-12-20T02:12:08.300Z",
  "status": "pending",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "pills": {
    "delivery": "not_shipped",
    "payment": "pending"
  },
  "items": [
    {
      "variantId": "69",
      "productId": "41",
      "name": "قميص كتان للدفع عند الاستلام - صغير",
      "sku": "EV4B-AR-SHIRT-1",
      "quantity": 2,
      "unitPrice": 3200,
      "lineTotal": 6400,
      "originalUnitPrice": 3200,
      "kind": "cart"
    }
  ],
  "totals": {
    "subtotal": 6400,
    "shipping": 500,
    "shippingPriceSource": "quote",
    "discountTotal": 0,
    "total": 6900,
    "itemCount": 2
  },
  "discounts": [],
  "buyer": {
    "name": "Amina Buyer",
    "phone": "+213555123405",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "Rue de test 1",
    "deliveryType": "home",
    "note": null
  },
  "assigneeId": null,
  "source": {
    "channel": "storefront",
    "source": "storefront",
    "attribution": null
  },
  "customFields": {
    "values": {},
    "missingFields": []
  },
  "people": [],
  "allowedActions": [
    "confirm",
    "cancel",
    "schedule",
    "set_custom_status",
    "mark_spam",
    "trust_device",
    "duplicate",
    "edit",
    "discount"
  ],
  "editable": true,
  "editReach": "all",
  "capabilities": {
    "ban": false
  }
}
```

### Merge the newer order: 200, the older one kept with both orders' pieces and the server's total

```http
POST http://127.0.0.1:23100/orders/260227743428382720/merge
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"181-F1UV34D0P6RZ1pvyBtIbVjBtEHw"
date: Sun, 20 Dec 2026 02:12:12 GMT

{
  "keptId": "260227734033141760",
  "keptNumber": "#00000009",
  "mergedId": "260227743428382720",
  "mergedNumber": "#00000010",
  "preview": {
    "before": {
      "goods": 3200,
      "shipping": 500,
      "discounts": 0,
      "total": 3700
    },
    "after": {
      "goods": 9600,
      "shipping": 500,
      "discounts": 0,
      "total": 10100
    },
    "delta": 6400,
    "drift": 0,
    "lines": [
      {
        "variantId": "69",
        "quantity": 3,
        "unitPrice": 3200,
        "lineTotal": 9600
      }
    ],
    "fields": [
      "items",
      "total"
    ]
  }
}
```

### The kept order: three pieces, the previewed total, still pending

```http
GET http://127.0.0.1:23100/orders/260227734033141760/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4ce-0OOjgKhw19Xhz1iCuoeYg0A03Sw"
date: Sun, 20 Dec 2026 02:12:13 GMT

{
  "id": "260227734033141760",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000009",
  "createdAt": "2026-12-20T02:12:06.145Z",
  "status": "pending",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "pills": {
    "delivery": "not_shipped",
    "payment": "pending"
  },
  "items": [
    {
      "variantId": "69",
      "productId": "41",
      "name": "قميص كتان للدفع عند الاستلام - صغير",
      "sku": "EV4B-AR-SHIRT-1",
      "quantity": 3,
      "unitPrice": 3200,
      "lineTotal": 9600,
      "originalUnitPrice": 3200,
      "kind": "cart"
    }
  ],
  "totals": {
    "subtotal": 9600,
    "shipping": 500,
    "shippingPriceSource": "quote",
    "discountTotal": 0,
    "total": 10100,
    "itemCount": 3
  },
  "discounts": [],
  "buyer": {
    "name": "Amina Buyer",
    "phone": "+213555123405",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "Rue de test 1",
    "deliveryType": "home",
    "note": null
  },
  "assigneeId": null,
  "source": {
    "channel": "storefront",
    "source": "storefront",
    "attribution": null
  },
  "customFields": {
    "values": {},
    "missingFields": []
  },
  "people": [],
  "allowedActions": [
    "confirm",
    "cancel",
    "schedule",
    "set_custom_status",
    "mark_spam",
    "trust_device",
    "duplicate",
    "edit",
    "discount"
  ],
  "editable": true,
  "editReach": "all",
  "capabilities": {
    "ban": false
  }
}
```

### The merged order: cancelled by the system

```http
GET http://127.0.0.1:23100/orders/260227743428382720/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4a0-J7REwKqagrEr8STw9UBH73S+l6k"
date: Sun, 20 Dec 2026 02:12:13 GMT

{
  "id": "260227743428382720",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000010",
  "createdAt": "2026-12-20T02:12:08.300Z",
  "status": "canceled",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "pills": {
    "delivery": "canceled",
    "payment": "not_due"
  },
  "items": [
    {
      "variantId": "69",
      "productId": "41",
      "name": "قميص كتان للدفع عند الاستلام - صغير",
      "sku": "EV4B-AR-SHIRT-1",
      "quantity": 2,
      "unitPrice": 3200,
      "lineTotal": 6400,
      "originalUnitPrice": 3200,
      "kind": "cart"
    }
  ],
  "totals": {
    "subtotal": 6400,
    "shipping": 500,
    "shippingPriceSource": "quote",
    "discountTotal": 0,
    "total": 6900,
    "itemCount": 2
  },
  "discounts": [],
  "buyer": {
    "name": "Amina Buyer",
    "phone": "+213555123405",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "Rue de test 1",
    "deliveryType": "home",
    "note": null
  },
  "assigneeId": null,
  "source": {
    "channel": "storefront",
    "source": "storefront",
    "attribution": null
  },
  "customFields": {
    "values": {},
    "missingFields": []
  },
  "people": [],
  "allowedActions": [
    "restore",
    "set_custom_status",
    "trust_device",
    "duplicate"
  ],
  "editable": false,
  "editReach": "note-only",
  "capabilities": {
    "ban": false
  }
}
```

### The kept order's timeline: a row linking to the merged order

```http
GET http://127.0.0.1:23100/orders/260227734033141760/timeline
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2ba-v60z8RrkBeU4lCG4nJEjbI1auqQ"
date: Sun, 20 Dec 2026 02:12:13 GMT

{
  "statusHistory": [
    {
      "date": "2026-12-20T02:12:06.145Z",
      "status": "pending",
      "duration": 7236
    }
  ],
  "events": [
    {
      "at": "2026-12-20T02:12:12.953Z",
      "kind": "edit",
      "from": null,
      "to": null,
      "actorKind": "staff",
      "actorId": "2",
      "commentId": null,
      "cancelReasonId": null,
      "scheduledAt": null,
      "changedFields": [
        "items",
        "total"
      ],
      "diff": {
        "totalBefore": 3700,
        "totalAfter": 10100,
        "shippingBefore": 500,
        "shippingAfter": 500,
        "shippingSource": "quote",
        "manualDiscount": 0,
        "qtyChanges": [
          "69:1:3"
        ]
      },
      "mergedWith": null
    },
    {
      "at": "2026-12-20T02:12:12.956Z",
      "kind": "edit",
      "from": null,
      "to": null,
      "actorKind": "staff",
      "actorId": "2",
      "commentId": null,
      "cancelReasonId": null,
      "scheduledAt": null,
      "changedFields": [],
      "diff": null,
      "mergedWith": "260227743428382720"
    }
  ]
}
```

### The merged order's timeline: a row linking back to the kept one

```http
GET http://127.0.0.1:23100/orders/260227743428382720/timeline
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"26f-69wIbjjzwWe6h7xMbeR13yQRSDA"
date: Sun, 20 Dec 2026 02:12:13 GMT

{
  "statusHistory": [
    {
      "date": "2026-12-20T02:12:08.300Z",
      "status": "pending",
      "duration": 4302
    },
    {
      "date": "2026-12-20T02:12:12.602Z",
      "status": "canceled",
      "duration": 916
    }
  ],
  "events": [
    {
      "at": "2026-12-20T02:12:12.602Z",
      "kind": "status",
      "from": "pending",
      "to": "canceled",
      "actorKind": "staff",
      "actorId": "2",
      "commentId": null,
      "cancelReasonId": null,
      "scheduledAt": null,
      "changedFields": [],
      "diff": null,
      "mergedWith": null
    },
    {
      "at": "2026-12-20T02:12:12.957Z",
      "kind": "edit",
      "from": null,
      "to": null,
      "actorKind": "staff",
      "actorId": "2",
      "commentId": null,
      "cancelReasonId": null,
      "scheduledAt": null,
      "changedFields": [],
      "diff": null,
      "mergedWith": "260227734033141760"
    }
  ]
}
```

### The list after: one pending order, one cancelled, no duplicate flag

```http
GET http://127.0.0.1:23100/orders?tab=all&q=0555123405
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"646-zrdcRZr1QHzJVeiZ4t1t/z7JZPo"
date: Sun, 20 Dec 2026 02:12:13 GMT

{
  "items": [
    {
      "id": "260227743428382720",
      "orderId": "10",
      "orderNumber": "#00000010",
      "storeId": "<STORE_DEMO>",
      "status": "Cancelled",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555123405",
      "customerName": "Amina Buyer",
      "itemCount": 2,
      "total": 6900,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-20T02:12:08.300Z",
      "statusSince": "2026-12-20T02:12:12.602Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 1,
      "address": "Rue de test 1"
    },
    {
      "id": "260227734033141760",
      "orderId": "9",
      "orderNumber": "#00000009",
      "storeId": "<STORE_DEMO>",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555123405",
      "customerName": "Amina Buyer",
      "itemCount": 3,
      "total": 10100,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-20T02:12:06.145Z",
      "statusSince": "2026-12-20T02:12:06.145Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Rue de test 1"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTIwVDAyOjEyOjA4LjMwMDAwMFoiLCIyNjAyMjc3NDM0MjgzODI3MjAiXQ",
    "endCursor": "WyIyMDI2LTEyLTIwVDAyOjEyOjA2LjE0NTAwMFoiLCIyNjAyMjc3MzQwMzMxNDE3NjAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### Merge the cancelled order again: 409 order-merge-not-pending, nothing written

```http
POST http://127.0.0.1:23100/orders/260227743428382720/merge
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"b7-AZLZVVmRty/gnBBvZxpNLD+N6Rs"
date: Sun, 20 Dec 2026 02:12:13 GMT

{
  "statusCode": 409,
  "code": "order-ops.order-merge-not-pending",
  "message": "One of these orders is no longer pending, so they cannot be merged.",
  "path": "/orders/260227743428382720/merge"
}
```

### Merge the kept order: 409 order-merge-no-twin (its twin is cancelled)

```http
POST http://127.0.0.1:23100/orders/260227734033141760/merge
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"a2-nZzWeIRYazDF9IJ3LZN4aY5YtSE"
date: Sun, 20 Dec 2026 02:12:13 GMT

{
  "statusCode": 409,
  "code": "order-ops.order-merge-no-twin",
  "message": "This order has no pending duplicate to merge with.",
  "path": "/orders/260227734033141760/merge"
}
```

