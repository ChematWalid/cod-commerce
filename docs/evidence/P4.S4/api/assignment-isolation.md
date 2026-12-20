# Another business: the second business's owner

Every distribution table and every order read is scoped to the caller's business (ADR 0002): the second business has its own settings and rules, never sees the first business's members, and an order or rule of the first business is not found (404, or `not-found` for that order in a bulk call).

### Its settings are the defaults, not the first business's evenly

```http
GET http://127.0.0.1:23100/orders/assignment-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1bd-CchJbGaJOGc2UKYEzjKfvW3dZec"
date: Sun, 20 Dec 2026 08:47:45 GMT

{
  "mode": "nobody",
  "reclaimMinutes": null,
  "maxHops": 3,
  "workingHours": {
    "timeZone": "Africa/Algiers",
    "week": [
      {
        "day": 0,
        "ranges": [
          {
            "start": "09:00",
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

### Its rules: none

```http
GET http://127.0.0.1:23100/orders/assignment-rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"
date: Sun, 20 Dec 2026 08:47:45 GMT

[]
```

### Its summary: only its own members, no flagged order

```http
GET http://127.0.0.1:23100/orders/assignment-settings/summary
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"c1-RDImaQwaNo2JvytEkITKViNIo4I"
date: Sun, 20 Dec 2026 08:47:46 GMT

{
  "mode": "nobody",
  "unassignedOpen": 0,
  "flagged": 0,
  "members": [
    {
      "administratorId": "3",
      "memberId": "260326780500451328",
      "name": "Second Owner",
      "openOrders": 0,
      "maxOpenOrders": null,
      "state": "eligible"
    }
  ]
}
```

### Take the first business's order back: 200 with not-found for it, nothing written

```http
POST http://127.0.0.1:23100/orders/assignee
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderIds": [
    "<ORDER_O2>"
  ],
  "assigneeId": null
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"44-rGnmaJVGAMSkseRw7aXYlwjo66M"
date: Sun, 20 Dec 2026 08:47:46 GMT

{
  "results": [
    {
      "orderId": "<ORDER_O2>",
      "outcome": "not-found"
    }
  ]
}
```

### Hand it to the first business's member: 422 assignee-not-eligible

```http
POST http://127.0.0.1:23100/orders/assignee
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "orderIds": [
    "<ORDER_O2>"
  ],
  "assigneeId": "10"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"8a-uyRr85i4cHMiFXkbj59cogc5czI"
date: Sun, 20 Dec 2026 08:47:46 GMT

{
  "statusCode": 422,
  "code": "distribution.assignee-not-eligible",
  "message": "Choose an active member of your team.",
  "path": "/orders/assignee"
}
```

### Update the first business's rule: 404 assignment-rule-not-found

```http
PUT http://127.0.0.1:23100/orders/assignment-rules/<RULE_BIG>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Hijack",
  "enabled": true,
  "conditions": {
    "totalAbove": 1
  },
  "targetIds": [
    "3"
  ]
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"93-1avZ/Cc8VB27qNpGK29NLsQLji8"
date: Sun, 20 Dec 2026 08:47:46 GMT

{
  "statusCode": 404,
  "code": "distribution.assignment-rule-not-found",
  "message": "Rule not found.",
  "path": "/orders/assignment-rules/<RULE_BIG>"
}
```

### Delete it: 404 assignment-rule-not-found

```http
DELETE http://127.0.0.1:23100/orders/assignment-rules/<RULE_BIG>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"93-1avZ/Cc8VB27qNpGK29NLsQLji8"
date: Sun, 20 Dec 2026 08:47:46 GMT

{
  "statusCode": 404,
  "code": "distribution.assignment-rule-not-found",
  "message": "Rule not found.",
  "path": "/orders/assignment-rules/<RULE_BIG>"
}
```

### Reorder with its id: 422 assignment-rule-order-mismatch

```http
PUT http://127.0.0.1:23100/orders/assignment-rules/reorder
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "<RULE_BIG>"
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"b0-3Gus+dwfmNJZTHkFz/5TR8DhDjA"
date: Sun, 20 Dec 2026 08:47:46 GMT

{
  "statusCode": 422,
  "code": "distribution.assignment-rule-order-mismatch",
  "message": "The rules changed meanwhile. Reload and try again.",
  "path": "/orders/assignment-rules/reorder"
}
```

### Save its own settings (in turn): 200

```http
PUT http://127.0.0.1:23100/orders/assignment-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "mode": "in-turn",
  "reclaimMinutes": null,
  "maxHops": 3,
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
etag: W/"1de-I7bKwmYfX9Nwl/wrKPfJyp4iwjU"
date: Sun, 20 Dec 2026 08:47:46 GMT

{
  "mode": "in-turn",
  "reclaimMinutes": null,
  "maxHops": 3,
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

### The first business's settings are untouched (evenly, 60 minutes)

```http
GET http://127.0.0.1:23100/orders/assignment-settings
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1db-coS7etW/Au7/7rRLJ8IGEvMkFdo"
date: Sun, 20 Dec 2026 08:47:46 GMT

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

### Its order is still Karim's, flagged

```http
GET http://127.0.0.1:23100/orders/<ORDER_O2>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"750-jEIhnQnyJFpoQb6iXfZ/cGi72UM"
date: Sun, 20 Dec 2026 08:47:47 GMT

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

