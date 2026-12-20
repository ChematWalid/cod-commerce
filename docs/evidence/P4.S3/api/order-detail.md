# Order detail: GET /orders/:id/detail

Everything the order page shows in one read (D4300 range): the lines, the money, the buyer with the commune's name, the discounts, the source, the custom fields and the actions this caller may take, by the order's public id (ADR 0003). `orders.view` on the order's store; an order of another business is 404.

### The one-piece pending order, as its owner sees it

```http
GET http://127.0.0.1:23100/orders/260169900335566848/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4cd-TE58q7Db2MylA6gLJxOOwBib440"
date: Sat, 19 Dec 2026 22:22:18 GMT

{
  "id": "260169900335566848",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000002",
  "createdAt": "2026-12-19T22:22:17.486Z",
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
    "phone": "+213555123456",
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

### The same order after the edit, the switch, the discount's removal and the contact change

```http
GET http://127.0.0.1:23100/orders/260169900335566848/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"511-xZXaGIqU1rrola81CQeDewWHHjA"
date: Sat, 19 Dec 2026 22:22:26 GMT

{
  "id": "260169900335566848",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000002",
  "createdAt": "2026-12-19T22:22:17.486Z",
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
      "unitPrice": 2720,
      "lineTotal": 8160,
      "originalUnitPrice": 3200,
      "kind": "cart"
    }
  ],
  "totals": {
    "subtotal": 8160,
    "shipping": 0,
    "shippingPriceSource": "quote",
    "discountTotal": 0,
    "total": 8160,
    "itemCount": 3
  },
  "discounts": [],
  "buyer": {
    "name": "Amina Buyer (called back)",
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "Rue de test 3",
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
    "values": {
      "gift_note": "Wrap it, please",
      "preferred_slot": "Evening"
    },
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

