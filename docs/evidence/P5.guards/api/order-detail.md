# GET /orders/:id/detail

A finished order no longer lists `assign` among its actions.

### The delivered order

```http
GET http://127.0.0.1:23100/orders/261763460033937408/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"653-Eg4+Ffvq0SJ20sbPeuuOpt1A/2c"

{
  "id": "261763460033937408",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000001",
  "createdAt": "2026-12-24T07:54:31.808Z",
  "status": "delivered",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": "2026-12-24T07:54:32.350Z",
  "cancelReasonId": null,
  "pills": {
    "delivery": "delivered",
    "payment": "collected"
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
    "name": "Nour Belaid",
    "phone": "+213555010000",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "1 Rue Didouche Mourad",
    "deliveryType": "home",
    "note": null
  },
  "standing": {
    "isBanned": false,
    "banReason": null,
    "customerId": "261763460293988352"
  },
  "capabilities": {
    "ban": true
  },
  "assigneeId": "2",
  "carrierAccountId": "<ACCOUNT>",
  "assignment": {
    "how": "auto",
    "reason": "creator",
    "ruleId": null,
    "hops": 0,
    "flagged": false,
    "assignedAt": "2026-12-24T07:54:32.223Z",
    "history": [
      {
        "at": "2026-12-24T07:54:32.231Z",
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
    "set_custom_status",
    "duplicate"
  ],
  "editable": false,
  "editReach": "note-only"
}
```

