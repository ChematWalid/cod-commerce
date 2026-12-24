# POST /orders/undispatch with a Maystro account

The worker reads the order's history, since one a driver had is never cancelled, then aborts it at the carrier; the order is Confirmed again.

### Ask: 202

```http
POST http://127.0.0.1:23100/orders/undispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261847255789604864"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"58-4uK+IkD6wvpYj6bQuy5fyd5VWj4"

{
  "batchId": "261847267156168704",
  "results": [
    {
      "id": "261847255789604864",
      "status": "open"
    }
  ]
}
```

### The carrier has cancelled it

```http
GET http://127.0.0.1:23100/orders/tracking/actions/261847267156168704
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"58-MKq0i+qQDHo9hs+iUA7a2j1ywfU"

{
  "batchId": "261847267156168704",
  "results": [
    {
      "id": "261847255789604864",
      "status": "done"
    }
  ]
}
```

### The order after it

```http
GET http://127.0.0.1:23100/orders/261847255789604864/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"673-fMNtU+iESgkfaBhARshPsSQeUPU"

{
  "id": "261847255789604864",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000004",
  "createdAt": "2026-12-24T13:27:30.514Z",
  "status": "confirmed",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": "2026-12-24T13:27:30.750Z",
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
    "phone": "+213555123456",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "1 Rue Didouche",
    "deliveryType": "home",
    "note": null
  },
  "standing": {
    "isBanned": false,
    "banReason": null,
    "customerId": "261847227964588032"
  },
  "capabilities": {
    "ban": true
  },
  "assigneeId": "2",
  "carrierAccountId": "<ACCOUNT_MAYSTRO>",
  "assignment": {
    "how": "auto",
    "reason": "creator",
    "ruleId": null,
    "hops": 0,
    "flagged": false,
    "assignedAt": "2026-12-24T13:27:30.671Z",
    "history": [
      {
        "at": "2026-12-24T13:27:30.672Z",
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
      "id": "2",
      "name": "Demo Owner"
    }
  ],
  "allowedActions": [
    "cancel",
    "set_custom_status",
    "duplicate",
    "edit",
    "discount",
    "assign",
    "dispatch"
  ],
  "editable": true,
  "editReach": "all"
}
```

