# Reclaim: the scheduled task `distribution-reclaim`

Every 5 minutes the worker takes an assigned Pending order nobody worked on for the business's reclaim minutes, counted in working hours only, and hands it to another eligible member (or keeps it when there is none); each hop restarts the clock, and the hop that reaches the business's most hand-overs flags the order for a manager (D4415). The run is the real task, started on demand by platform staff (`runScheduledTask`); the clock is moved by data: the order's `assignedAt` is set three days back with SQL, since no endpoint can age an order. Karim's limit is lifted to 10 for the run so he can take the order back.

### Settings: reclaim after 60 working minutes, two hand-overs

```http
PUT http://127.0.0.1:23100/orders/assignment-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "mode": "evenly",
  "reclaimMinutes": 60,
  "maxHops": 2,
  "workingHours": {
    "timeZone": "Africa/Algiers",
    "week": [
      {
        "day": 0,
        "ranges": [
          {
            "start": "09:00",
            "end": "12:00"
          },
          {
            "start": "14:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 1,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 2,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 3,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 4,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 5,
        "ranges": []
      },
      {
        "day": 6,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      }
    ]
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1db-coS7etW/Au7/7rRLJ8IGEvMkFdo"
date: Sun, 20 Dec 2026 08:47:31 GMT

{
  "mode": "evenly",
  "reclaimMinutes": 60,
  "maxHops": 2,
  "workingHours": {
    "timeZone": "Africa/Algiers",
    "week": [
      {
        "day": 0,
        "ranges": [
          {
            "start": "09:00",
            "end": "12:00"
          },
          {
            "start": "14:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 1,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 2,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 3,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 4,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      },
      {
        "day": 5,
        "ranges": []
      },
      {
        "day": 6,
        "ranges": [
          {
            "start": "09:00",
            "end": "18:00"
          }
        ]
      }
    ]
  }
}
```

### Before: the order is Karim's, no hop, not flagged

```http
GET http://127.0.0.1:23100/orders/<ORDER_O2>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"613-8XgCllSMPVGh/NRG5zDnCOzo5uQ"
date: Sun, 20 Dec 2026 08:47:31 GMT

{
  "id": "<ORDER_O2>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000002",
  "createdAt": "2026-12-20T08:47:01.566Z",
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
    "assignedAt": "2026-12-20T08:47:02.108Z",
    "history": [
      {
        "at": "2026-12-20T08:47:02.110Z",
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

### The order's clock moved three days back

```console
$ UPDATE cod_order SET assignedAt = now() - interval '3 days', lastTouchedAt = NULL WHERE id = <ORDER>
UPDATE 1
```

### Run the reclaim task (platform staff)

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]

{
  "query": "mutation ($id: String!) { runScheduledTask(id: $id) { success } }",
  "variables": {
    "id": "distribution-reclaim"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"2f-wN1hl7TSDKwm/T192hV+CnVSC6o"
date: Sun, 20 Dec 2026 08:47:32 GMT

{
  "data": {
    "runScheduledTask": {
      "success": true
    }
  }
}
```

### After the first run: the order moved to the owner (the clerk is paused), one hop, reason reclaim, not flagged yet

```http
GET http://127.0.0.1:23100/orders/<ORDER_O2>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6c1-c8Q3cftNu7gexsjlbiaw6WRqmmg"
date: Sun, 20 Dec 2026 08:47:35 GMT

{
  "id": "<ORDER_O2>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000002",
  "createdAt": "2026-12-20T08:47:01.566Z",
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
  "assigneeId": "2",
  "assignment": {
    "how": "auto",
    "reason": "reclaim",
    "ruleId": null,
    "hops": 1,
    "flagged": false,
    "assignedAt": "2026-12-20T08:47:34.667Z",
    "history": [
      {
        "at": "2026-12-20T08:47:34.669Z",
        "fromAssigneeId": "10",
        "toAssigneeId": "2",
        "how": "auto",
        "reason": "reclaim",
        "actorKind": "system",
        "actorId": null
      },
      {
        "at": "2026-12-20T08:47:02.110Z",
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
      "id": "2",
      "name": "Demo Owner"
    },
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

### The clock moved three days back again

```console
$ UPDATE cod_order SET assignedAt = now() - interval '3 days', lastTouchedAt = NULL WHERE id = <ORDER>
UPDATE 1
```

### Run the reclaim task again

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]

{
  "query": "mutation ($id: String!) { runScheduledTask(id: $id) { success } }",
  "variables": {
    "id": "distribution-reclaim"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"2f-wN1hl7TSDKwm/T192hV+CnVSC6o"
date: Sun, 20 Dec 2026 08:47:35 GMT

{
  "data": {
    "runScheduledTask": {
      "success": true
    }
  }
}
```

### After the second run: back with Karim, two hops (the most allowed), flagged for a manager, three changes in the history

```http
GET http://127.0.0.1:23100/orders/<ORDER_O2>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"750-jEIhnQnyJFpoQb6iXfZ/cGi72UM"
date: Sun, 20 Dec 2026 08:47:45 GMT

{
  "id": "<ORDER_O2>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000002",
  "createdAt": "2026-12-20T08:47:01.566Z",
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
    "reason": "reclaim",
    "ruleId": null,
    "hops": 2,
    "flagged": true,
    "assignedAt": "2026-12-20T08:47:44.647Z",
    "history": [
      {
        "at": "2026-12-20T08:47:44.649Z",
        "fromAssigneeId": "2",
        "toAssigneeId": "10",
        "how": "auto",
        "reason": "reclaim",
        "actorKind": "system",
        "actorId": null
      },
      {
        "at": "2026-12-20T08:47:34.669Z",
        "fromAssigneeId": "10",
        "toAssigneeId": "2",
        "how": "auto",
        "reason": "reclaim",
        "actorKind": "system",
        "actorId": null
      },
      {
        "at": "2026-12-20T08:47:02.110Z",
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

