# POST /customers/:id/block

The cancel reason is checked before the ban: a refusal bans nothing (issue 619).

### No reason: 422

```http
POST http://127.0.0.1:23100/customers/261763462860902400/block
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "reason": "other",
  "alsoCancelUnshipped": true
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"2b-0V82SKs+t559kLHGTBr4zD9p0c4"

{
  "code": "order-ops.cancel-reason-required"
}
```

### The reason asks for a note: 422

```http
POST http://127.0.0.1:23100/customers/261763462860902400/block
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "reason": "other",
  "alsoCancelUnshipped": true,
  "cancelReasonId": "261763456758185985"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"29-8MDBcD/DtRBjJEmG4XBcVl/1vgY"

{
  "code": "order-ops.cancel-note-required"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/customers/261763462860902400/block
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "reason": "other"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"1e-9wG1NbyZm2tko8E9eHt0zffo2Ik"

{
  "code": "customers.not-found"
}
```

### Still not blocked

```http
GET http://127.0.0.1:23100/customers/261763462860902400
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"63c-RQiu5V2I8rdfgzUvtvJJC31rjxc"

{
  "id": "261763462860902400",
  "name": "Karim Messaoudi",
  "phone": "+213555010001",
  "phoneVisible": true,
  "wilayaCode": "16",
  "communeOns": 1601,
  "firstOrderAt": "2026-12-24T07:54:32.563Z",
  "lastOrderAt": "2026-12-24T07:54:32.563Z",
  "kpis": {
    "orders": {
      "count": 1,
      "inProgress": 1
    },
    "delivered": {
      "count": 0,
      "of": 0,
      "percent": null
    },
    "returned": {
      "count": 0,
      "lastAt": null
    },
    "spent": 0
  },
  "internalNote": "",
  "isBanned": false,
  "banReason": null,
  "bannedAt": null,
  "mayBlock": true,
  "inProgress": {
    "items": [
      {
        "id": "261763462714097664",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000002",
        "status": "confirmed",
        "createdAt": "2026-12-24T07:54:32.563Z",
        "itemCount": 1,
        "total": 3700
      }
    ],
    "total": 1
  },
  "orders": {
    "items": [
      {
        "id": "261763462714097664",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000002",
        "status": "confirmed",
        "createdAt": "2026-12-24T07:54:32.563Z",
        "itemCount": 1,
        "total": 3700
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 50
  },
  "addresses": [
    {
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "count": 1
    }
  ],
  "block": {
    "ordersPlaced": 1,
    "cancellable": 1,
    "reasonRequired": true,
    "cancelReasons": [
      {
        "id": "261763456644939776",
        "name": "لم يرد على الهاتف",
        "askForNote": false
      },
      {
        "id": "261763456678494208",
        "name": "غيّر رأيه",
        "askForNote": false
      },
      {
        "id": "261763456695271424",
        "name": "سعر التوصيل مرتفع",
        "askForNote": false
      },
      {
        "id": "261763456712048640",
        "name": "طلب وهمي / غير جاد",
        "askForNote": false
      },
      {
        "id": "261763456728825857",
        "name": "طلب مكرر",
        "askForNote": false
      },
      {
        "id": "261763456745603072",
        "name": "المنتج غير متوفر",
        "askForNote": false
      },
      {
        "id": "261763456758185985",
        "name": "أخرى",
        "askForNote": true
      }
    ]
  }
}
```

### With the reason and its note

```http
POST http://127.0.0.1:23100/customers/261763462860902400/block
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "reason": "other",
  "alsoCancelUnshipped": true,
  "cancelReasonId": "261763456758185985",
  "note": "Commande fictive"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"43-ZHU2pVk192uHT8rOaQD9Cpt67sY"

{
  "created": true,
  "cancelled": 1,
  "skipped": 0,
  "failed": 0,
  "remaining": 0
}
```

### The cancelled order carries the reason

```http
GET http://127.0.0.1:23100/orders/261763462714097664/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"79c-yk8FoQt0p/wJQ1BTL6VTaeO5n18"

{
  "id": "261763462714097664",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000002",
  "createdAt": "2026-12-24T07:54:32.563Z",
  "status": "canceled",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": "2026-12-24T07:54:32.971Z",
  "cancelReasonId": "261763456758185985",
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
    "name": "Karim Messaoudi",
    "phone": "+213555010001",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "14 Boulevard Zirout Youcef",
    "deliveryType": "home",
    "note": null
  },
  "standing": {
    "isBanned": true,
    "banReason": "other",
    "customerId": null
  },
  "capabilities": {
    "ban": false
  },
  "assigneeId": null,
  "carrierAccountId": null,
  "assignment": {
    "how": "manual",
    "reason": "unassigned",
    "ruleId": null,
    "hops": 0,
    "flagged": false,
    "assignedAt": "2026-12-24T07:54:44.644Z",
    "history": [
      {
        "at": "2026-12-24T07:54:44.646Z",
        "fromAssigneeId": "5",
        "toAssigneeId": null,
        "how": "manual",
        "reason": "unassigned",
        "actorKind": "staff",
        "actorId": "2"
      },
      {
        "at": "2026-12-24T07:54:36.818Z",
        "fromAssigneeId": "2",
        "toAssigneeId": "5",
        "how": "manual",
        "reason": "manual",
        "actorKind": "staff",
        "actorId": "2"
      },
      {
        "at": "2026-12-24T07:54:32.854Z",
        "fromAssigneeId": null,
        "toAssigneeId": "2",
        "how": "auto",
        "reason": "creator",
        "actorKind": "staff",
        "actorId": "2"
      }
    ]
  },
  "source": {
    "channel": "dashboard",
    "source": "dashboard",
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
    "restore",
    "set_custom_status",
    "duplicate"
  ],
  "editable": false,
  "editReach": "note-only"
}
```

### The stored note ends "customer blocked" (no endpoint returns it)

```console
$ SELECT "cancelNote" FROM cod_order
Commande fictive
customer blocked
```

