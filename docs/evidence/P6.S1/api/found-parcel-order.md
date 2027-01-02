# A found parcel gets its own order

The carrier has a parcel of an order that was cancelled since. `POST /orders/:id/parcel-doubts/settle` makes an order for it from what it was sent with. Needs `orders.parcels.settle-doubt`.

### The order is cancelled and its unit is on the shelf

```console
$ select the order and its product's stock
order: Cancelled
stock: 5 on the shelf, 0 reserved
```

### The parcel leads to an order of its own

```http
GET http://127.0.0.1:23100/orders/<ORDER_APART>/parcel-doubts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"19e-bc3ij05o0I7RPfWYXx5BmTns7i8"
date: Sat, 02 Jan 2027 10:06:46 GMT

[
  {
    "parcelId": "<PARCEL_APART>",
    "state": "notAdopted",
    "answers": [
      "carrierHasIt"
    ],
    "leadsTo": "ownOrder",
    "blockedBy": null,
    "agent": {
      "id": "265058008323592192",
      "name": "Elogistia Annaba",
      "system": "elogistia"
    },
    "sentAt": "2027-01-02T10:05:53.965Z",
    "foundNumber": "ELO-SYN-FOUND",
    "neverSentAt": "2027-01-02T10:05:56.293Z",
    "isCarrierStillAsked": false,
    "needsTrackingNumber": false,
    "needsCarrierParcelId": false,
    "countedSince": []
  }
]
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/orders/<ORDER_APART>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_APART>",
  "answer": "carrierHasIt"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"99-kl5/I+2NLA7jMC47gcR2GouPsec"
date: Sat, 02 Jan 2027 10:06:47 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T10:06:47.203Z",
  "path": "/orders/<ORDER_APART>/parcel-doubts/settle"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/orders/<ORDER_APART>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_APART>",
  "answer": "carrierHasIt"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"8a-5woK0y+IOmF3JNc6RebKhyUhLoY"
date: Sat, 02 Jan 2027 10:06:47 GMT

{
  "statusCode": 404,
  "code": "carriers.order-not-found",
  "message": "Order not found.",
  "path": "/orders/<ORDER_APART>/parcel-doubts/settle"
}
```

### Make an order for it

```http
POST http://127.0.0.1:23100/orders/<ORDER_APART>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_APART>",
  "answer": "carrierHasIt"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"67-mOcz+ACBm5HSY9e6WMjEHAw6fBg"
date: Sat, 02 Jan 2027 10:06:47 GMT

{
  "outcome": "ownOrder",
  "shortItems": [],
  "ownOrder": {
    "id": "<ORDER_MADE>",
    "orderNumber": "#00000032"
  }
}
```

### Said again: 409

```http
POST http://127.0.0.1:23100/orders/<ORDER_APART>/parcel-doubts/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "parcelId": "<PARCEL_APART>",
  "answer": "carrierHasIt"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"c5-UouXgycyPD46LE5j+VlC5yyvrFE"
date: Sat, 02 Jan 2027 10:06:47 GMT

{
  "statusCode": 409,
  "code": "carriers.parcel-answered",
  "message": "This parcel already has its own order. Reload the page.",
  "path": "/orders/<ORDER_APART>/parcel-doubts/settle",
  "answer": "ownOrder"
}
```

### The new order names the first one

```http
GET http://127.0.0.1:23100/orders/<ORDER_MADE>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"63b-N26fI4OU9YEFmeqiqAPEcz0pILg"
date: Sat, 02 Jan 2027 10:06:48 GMT

{
  "id": "<ORDER_MADE>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000032",
  "createdAt": "2027-01-02T10:06:47.436Z",
  "status": "dispatched",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "pills": {
    "delivery": "to-desk",
    "payment": "pending"
  },
  "items": [
    {
      "variantId": "126",
      "productId": "92",
      "name": "Synthetic bench",
      "sku": "",
      "quantity": 1,
      "unitPrice": 2500,
      "lineTotal": 2500,
      "originalUnitPrice": 2500,
      "kind": "cart",
      "contents": null,
      "components": [],
      "isPack": false
    }
  ],
  "totals": {
    "subtotal": 2500,
    "shipping": 500,
    "shippingPriceSource": "quote",
    "discountTotal": 0,
    "total": 3000,
    "itemCount": 1
  },
  "discounts": [],
  "buyer": {
    "name": "Mounir Belkacem",
    "phone": "+213555010023",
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
    "customerId": "<CUSTOMER_FOUND>"
  },
  "capabilities": {
    "ban": true
  },
  "assigneeId": "2",
  "carrierAccountId": "265058008323592192",
  "acceptance": null,
  "assignment": {
    "how": null,
    "reason": null,
    "ruleId": null,
    "hops": 0,
    "flagged": false,
    "assignedAt": null,
    "history": []
  },
  "foundParcel": {
    "firstOrder": {
      "id": "<ORDER_APART>",
      "orderNumber": "#00000029"
    },
    "madeOrders": []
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
    "duplicate",
    "edit",
    "assign"
  ],
  "editable": false,
  "editReach": "contact",
  "awaitsParcelAnswer": false,
  "paymentEditable": true
}
```

### The first order names the new one

```http
GET http://127.0.0.1:23100/orders/<ORDER_APART>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6e9-WY3NJa5w/vB6hr6r5a3q6WJRZRc"
date: Sat, 02 Jan 2027 10:06:48 GMT

{
  "id": "<ORDER_APART>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000029",
  "createdAt": "2027-01-02T10:05:53.328Z",
  "status": "canceled",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": "2027-01-02T10:05:53.662Z",
  "cancelReasonId": null,
  "pills": {
    "delivery": "canceled",
    "payment": "not_due"
  },
  "items": [
    {
      "variantId": "126",
      "productId": "92",
      "name": "Synthetic bench",
      "sku": "",
      "quantity": 1,
      "unitPrice": 2500,
      "lineTotal": 2500,
      "originalUnitPrice": 2500,
      "kind": "cart",
      "contents": null,
      "components": [],
      "isPack": false
    }
  ],
  "totals": {
    "subtotal": 2500,
    "shipping": 500,
    "shippingPriceSource": "quote",
    "discountTotal": 0,
    "total": 3000,
    "itemCount": 1
  },
  "discounts": [],
  "buyer": {
    "name": "Mounir Belkacem",
    "phone": "+213555010023",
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
    "customerId": "<CUSTOMER_FOUND>"
  },
  "capabilities": {
    "ban": true
  },
  "assigneeId": "2",
  "carrierAccountId": null,
  "acceptance": null,
  "assignment": {
    "how": "auto",
    "reason": "creator",
    "ruleId": null,
    "hops": 0,
    "flagged": false,
    "assignedAt": "2027-01-02T10:05:53.562Z",
    "history": [
      {
        "at": "2027-01-02T10:05:53.564Z",
        "fromAssigneeId": null,
        "toAssigneeId": "2",
        "how": "auto",
        "reason": "creator",
        "actorKind": "staff",
        "actorId": "2"
      }
    ]
  },
  "foundParcel": {
    "firstOrder": null,
    "madeOrders": [
      {
        "id": "<ORDER_MADE>",
        "orderNumber": "#00000032"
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
    "restore",
    "set_custom_status",
    "duplicate"
  ],
  "editable": false,
  "editReach": "note-only",
  "awaitsParcelAnswer": false,
  "paymentEditable": true
}
```

### The shipment of the first order says that its parcel has an order of its own

```http
GET http://127.0.0.1:23100/orders/<ORDER_APART>/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"176-kFMynA6S7C3MwESXdNPcbKdfMvA"
date: Sat, 02 Jan 2027 10:06:48 GMT

{
  "parcel": {
    "id": "<PARCEL_APART>",
    "state": "failed",
    "reason": "carrierNoAnswer",
    "hasOwnOrder": true,
    "agent": {
      "id": "265058008323592192",
      "name": "Elogistia Annaba",
      "system": "elogistia"
    },
    "trackingNumber": null,
    "trackingStatus": null,
    "openingAllowed": false,
    "createdAt": "2027-01-02T10:05:53.965Z",
    "dispatchedAt": null,
    "orderDisagrees": false,
    "check": null,
    "rerouted": null
  },
  "doubts": []
}
```

### The new order is shipped and its unit left the shelf once

```console
$ select the order and its product's stock
order: Shipped
stock: 4 on the shelf, 0 reserved
```

