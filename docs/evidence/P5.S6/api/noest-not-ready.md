# Sending with a NOEST account

No parcel can be sent with it yet, so a dispatch refuses the order and a store may not default to it.

### Dispatch: the order is refused as carrierNotReady

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261847227868123136"
  ],
  "agentId": "<ACCOUNT_NOEST>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"8b-lmk0CB1A3utubRI5EmqSke3CqZg"

{
  "dispatchBatchId": "261847228514045952",
  "preflightFailures": [
    {
      "codOrderId": "261847227868123136",
      "reason": "carrierNotReady",
      "detail": null
    }
  ]
}
```

### The order is still Confirmed

```http
GET http://127.0.0.1:23100/orders/261847227868123136/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"664-4VWQEhBr1H6r20AExZolj6mPrCw"

{
  "id": "261847227868123136",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000001",
  "createdAt": "2026-12-24T13:27:23.802Z",
  "status": "confirmed",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": "2026-12-24T13:27:24.088Z",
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
    "name": "Lina Haddad",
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
  "carrierAccountId": null,
  "assignment": {
    "how": "auto",
    "reason": "creator",
    "ruleId": null,
    "hops": 0,
    "flagged": false,
    "assignedAt": "2026-12-24T13:27:24.017Z",
    "history": [
      {
        "at": "2026-12-24T13:27:24.019Z",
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

### It has no parcel

```http
GET http://127.0.0.1:23100/orders/261847227868123136/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"f-2JOvaT9Zw0GOcBKXFISH9C1PytQ"

{
  "parcel": null
}
```

### As the store's default carrier: refused

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: CHANNEL_DEMO

{
  "query": "mutation ($id: String!, $input: UpdateStoreInput!) { updateStore(id: $id, input: $input) { id defaultCarrierId defaultDeliveryFeeGroupId } }",
  "variables": {
    "id": "<STORE_DEMO>",
    "input": {
      "defaultCarrierId": "<ACCOUNT_NOEST>"
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"be-so/z/hNWc8f5nsxLgdOYi28PGLw"
date: Thu, 24 Dec 2026 13:27:24 GMT

{
  "errors": [
    {
      "message": "The linked record does not exist",
      "locations": [
        {
          "line": 1,
          "column": 54
        }
      ],
      "path": [
        "updateStore"
      ],
      "extensions": {
        "code": "tenancy.store-reference-not-found"
      }
    }
  ],
  "data": null
}
```

