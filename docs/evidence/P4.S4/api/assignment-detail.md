# The order detail's assignment block: GET /orders/:id/detail

`assigneeId` and `assignment` (D4404, D4418): how the order got its assignee (`how`: auto or manual, `reason`, the rule's id), the reclaim hops and the flag, and the latest changes newest first; `people` names the administrators the page shows. `allowedActions` lists `assign` only for a caller with `orders.edit` and `orders.view-all` on the order's store (R1).

### An order a rule assigned: reason rule, the rule's id, one change from nobody

```http
GET http://127.0.0.1:23100/orders/<ORDER_O5>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"61e-Jclw6/MwYVbVhsaE9k+HpRYNRqk"
date: Sun, 20 Dec 2026 09:42:51 GMT

{
  "id": "<ORDER_O5>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000005",
  "createdAt": "2026-12-20T09:42:36.197Z",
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
    "name": "Lina Cherif",
    "phone": "+213555410005",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "Rue de test 405",
    "deliveryType": "home",
    "note": null
  },
  "assigneeId": "10",
  "assignment": {
    "how": "auto",
    "reason": "rule",
    "ruleId": "<RULE_BIG>",
    "hops": 0,
    "flagged": false,
    "assignedAt": "2026-12-20T09:42:36.846Z",
    "history": [
      {
        "at": "2026-12-20T09:42:36.848Z",
        "fromAssigneeId": null,
        "toAssigneeId": "10",
        "how": "auto",
        "reason": "rule",
        "actorKind": "system",
        "actorId": null
      }
    ]
  },
  "source": {
    "channel": "storefront",
    "source": "storefront",
    "attribution": null
  },
  "customFields": {
    "values": {},
    "missingFields": []
  },
  "people": [
    {
      "id": "10",
      "name": "Karim Haddad"
    }
  ],
  "allowedActions": [
    "confirm",
    "cancel",
    "schedule",
    "set_custom_status",
    "mark_spam",
    "trust_device",
    "duplicate",
    "edit",
    "discount",
    "assign"
  ],
  "editable": true,
  "editReach": "all",
  "capabilities": {
    "ban": false
  }
}
```

### An order its product's manager received: reason product-manager

```http
GET http://127.0.0.1:23100/orders/<ORDER_O6>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"608-ECfmpOgN0AMaN649z3vHWAkc3yk"
date: Sun, 20 Dec 2026 09:42:51 GMT

{
  "id": "<ORDER_O6>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000006",
  "createdAt": "2026-12-20T09:42:40.556Z",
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
      "variantId": "73",
      "productId": "43",
      "name": "Wool scarf for cash on delivery - Small",
      "sku": "EV4S4-AR-SCARF-1",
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
    "name": "Omar Brahimi",
    "phone": "+213666410006",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "Rue de test 406",
    "deliveryType": "home",
    "note": null
  },
  "assigneeId": "2",
  "assignment": {
    "how": "auto",
    "reason": "product-manager",
    "ruleId": null,
    "hops": 0,
    "flagged": false,
    "assignedAt": "2026-12-20T09:42:41.093Z",
    "history": [
      {
        "at": "2026-12-20T09:42:41.095Z",
        "fromAssigneeId": null,
        "toAssigneeId": "2",
        "how": "auto",
        "reason": "product-manager",
        "actorKind": "system",
        "actorId": null
      }
    ]
  },
  "source": {
    "channel": "storefront",
    "source": "storefront",
    "attribution": null
  },
  "customFields": {
    "values": {},
    "missingFields": []
  },
  "people": [
    {
      "id": "2",
      "name": "Demo Owner"
    }
  ],
  "allowedActions": [
    "confirm",
    "cancel",
    "schedule",
    "set_custom_status",
    "mark_spam",
    "trust_device",
    "duplicate",
    "edit",
    "discount",
    "assign"
  ],
  "editable": true,
  "editReach": "all",
  "capabilities": {
    "ban": false
  }
}
```

### An order handed over by hand (the owner's bulk call): how manual, the actor named

```http
GET http://127.0.0.1:23100/orders/<ORDER_O3>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6be-B25kdxuYZkbA96eqLhi2He9HYaI"
date: Sun, 20 Dec 2026 09:42:51 GMT

{
  "id": "<ORDER_O3>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000003",
  "createdAt": "2026-12-20T09:42:27.394Z",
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
    "name": "Samia Kaci",
    "phone": "+213666410003",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "Rue de test 403",
    "deliveryType": "home",
    "note": null
  },
  "assigneeId": "10",
  "assignment": {
    "how": "manual",
    "reason": "manual",
    "ruleId": null,
    "hops": 0,
    "flagged": false,
    "assignedAt": "2026-12-20T09:42:50.347Z",
    "history": [
      {
        "at": "2026-12-20T09:42:50.349Z",
        "fromAssigneeId": "2",
        "toAssigneeId": "10",
        "how": "manual",
        "reason": "manual",
        "actorKind": "staff",
        "actorId": "2"
      },
      {
        "at": "2026-12-20T09:42:28.039Z",
        "fromAssigneeId": null,
        "toAssigneeId": "2",
        "how": "auto",
        "reason": "evenly",
        "actorKind": "system",
        "actorId": null
      }
    ]
  },
  "source": {
    "channel": "storefront",
    "source": "storefront",
    "attribution": null
  },
  "customFields": {
    "values": {},
    "missingFields": []
  },
  "people": [
    {
      "id": "10",
      "name": "Karim Haddad"
    },
    {
      "id": "2",
      "name": "Demo Owner"
    }
  ],
  "allowedActions": [
    "confirm",
    "cancel",
    "schedule",
    "set_custom_status",
    "mark_spam",
    "trust_device",
    "duplicate",
    "edit",
    "discount",
    "assign"
  ],
  "editable": true,
  "editReach": "all",
  "capabilities": {
    "ban": false
  }
}
```

### An order taken back: no assignee, reason unassigned

```http
GET http://127.0.0.1:23100/orders/<ORDER_O1>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"755-VwJYYBaU6HfqDBdK47W6HqSHZ+c"
date: Sun, 20 Dec 2026 09:42:51 GMT

{
  "id": "<ORDER_O1>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000001",
  "createdAt": "2026-12-20T09:42:18.343Z",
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
    "name": "Amina Benali",
    "phone": "+213555410001",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "Rue de test 401",
    "deliveryType": "home",
    "note": null
  },
  "assigneeId": null,
  "assignment": {
    "how": "manual",
    "reason": "unassigned",
    "ruleId": null,
    "hops": 0,
    "flagged": false,
    "assignedAt": "2026-12-20T09:42:50.543Z",
    "history": [
      {
        "at": "2026-12-20T09:42:50.544Z",
        "fromAssigneeId": "5",
        "toAssigneeId": null,
        "how": "manual",
        "reason": "unassigned",
        "actorKind": "staff",
        "actorId": "2"
      },
      {
        "at": "2026-12-20T09:42:49.999Z",
        "fromAssigneeId": "2",
        "toAssigneeId": "5",
        "how": "manual",
        "reason": "manual",
        "actorKind": "staff",
        "actorId": "2"
      },
      {
        "at": "2026-12-20T09:42:19.152Z",
        "fromAssigneeId": null,
        "toAssigneeId": "2",
        "how": "auto",
        "reason": "evenly",
        "actorKind": "system",
        "actorId": null
      }
    ]
  },
  "source": {
    "channel": "storefront",
    "source": "storefront",
    "attribution": null
  },
  "customFields": {
    "values": {},
    "missingFields": []
  },
  "people": [
    {
      "id": "5",
      "name": "Orders Member"
    },
    {
      "id": "2",
      "name": "Demo Owner"
    }
  ],
  "allowedActions": [
    "confirm",
    "cancel",
    "schedule",
    "set_custom_status",
    "mark_spam",
    "trust_device",
    "duplicate",
    "edit",
    "discount",
    "assign"
  ],
  "editable": true,
  "editReach": "all",
  "capabilities": {
    "ban": false
  }
}
```

### Karim reads his own order: the block is there, but there is no assign action for him

```http
GET http://127.0.0.1:23100/orders/<ORDER_O2>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5d5-UUKfhlcLdFZcnKGi2lJGaaMVrO4"
date: Sun, 20 Dec 2026 09:42:51 GMT

{
  "id": "<ORDER_O2>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000002",
  "createdAt": "2026-12-20T09:42:22.916Z",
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
    "name": "Yacine Haddad",
    "phone": "+213555410002",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "Rue de test 402",
    "deliveryType": "home",
    "note": null
  },
  "assigneeId": "10",
  "assignment": {
    "how": "auto",
    "reason": "evenly",
    "ruleId": null,
    "hops": 0,
    "flagged": false,
    "assignedAt": "2026-12-20T09:42:23.809Z",
    "history": [
      {
        "at": "2026-12-20T09:42:23.813Z",
        "fromAssigneeId": null,
        "toAssigneeId": "10",
        "how": "auto",
        "reason": "evenly",
        "actorKind": "system",
        "actorId": null
      }
    ]
  },
  "source": {
    "channel": "storefront",
    "source": "storefront",
    "attribution": null
  },
  "customFields": {
    "values": {},
    "missingFields": []
  },
  "people": [
    {
      "id": "10",
      "name": "Karim Haddad"
    }
  ],
  "allowedActions": [
    "set_custom_status",
    "mark_spam",
    "trust_device",
    "edit"
  ],
  "editable": true,
  "editReach": "all",
  "capabilities": {
    "ban": false
  }
}
```

