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
etag: W/"18c-hLBBAyf/kJYZVSQq3Jbzj9ugoAY"
date: Fri, 01 Jan 2027 21:08:50 GMT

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
      "id": "264862361796481024",
      "name": "Elogistia Annaba",
      "system": "elogistia"
    },
    "sentAt": "2027-01-01T21:08:28.156Z",
    "foundNumber": "ELO-SYN-FOUND",
    "neverSentAt": "2027-01-01T21:08:30.401Z",
    "isCarrierStillAsked": false,
    "needsTrackingNumber": false,
    "needsCarrierParcelId": false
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
etag: W/"99-H1Ng9xbmSyEpMGhVRAi9pgogDmM"
date: Fri, 01 Jan 2027 21:08:51 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T21:08:51.143Z",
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
etag: W/"8a-fBxguxjJl+dg6rSNVUJAr3CHbLk"
date: Fri, 01 Jan 2027 21:08:51 GMT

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
etag: W/"67-RJiI3dIlfbtkxakKax6eZymAoAA"
date: Fri, 01 Jan 2027 21:08:51 GMT

{
  "outcome": "ownOrder",
  "shortItems": [],
  "ownOrder": {
    "id": "<ORDER_MADE>",
    "orderNumber": "#00000028"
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
etag: W/"c5-ZzYYBEW98UfZZ8lpuW1yBBdehE0"
date: Fri, 01 Jan 2027 21:08:51 GMT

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
etag: W/"63b-Gs3MiC9EStOnw8OlfpWK9aJGI0A"
date: Fri, 01 Jan 2027 21:08:51 GMT

{
  "id": "<ORDER_MADE>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000028",
  "createdAt": "2027-01-01T21:08:51.328Z",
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
      "variantId": "125",
      "productId": "91",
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
    "phone": "+213555010021",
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
    "customerId": "264862361284771840"
  },
  "capabilities": {
    "ban": true
  },
  "assigneeId": "2",
  "carrierAccountId": "264862361796481024",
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
      "orderNumber": "#00000027"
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
etag: W/"6e9-O95HRmbK6CnluMvis6zKcd6yYgo"
date: Fri, 01 Jan 2027 21:08:51 GMT

{
  "id": "<ORDER_APART>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000027",
  "createdAt": "2027-01-01T21:08:27.507Z",
  "status": "canceled",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": "2027-01-01T21:08:27.901Z",
  "cancelReasonId": null,
  "pills": {
    "delivery": "canceled",
    "payment": "not_due"
  },
  "items": [
    {
      "variantId": "125",
      "productId": "91",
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
    "phone": "+213555010021",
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
    "customerId": "264862361284771840"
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
    "assignedAt": "2027-01-01T21:08:27.820Z",
    "history": [
      {
        "at": "2027-01-01T21:08:27.821Z",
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
        "orderNumber": "#00000028"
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
etag: W/"176-zGwotS1bvdJSDElTIa1Ei0/f0Vc"
date: Fri, 01 Jan 2027 21:08:52 GMT

{
  "parcel": {
    "id": "<PARCEL_APART>",
    "state": "failed",
    "reason": "carrierNoAnswer",
    "hasOwnOrder": true,
    "agent": {
      "id": "264862361796481024",
      "name": "Elogistia Annaba",
      "system": "elogistia"
    },
    "trackingNumber": null,
    "trackingStatus": null,
    "openingAllowed": false,
    "createdAt": "2027-01-01T21:08:28.156Z",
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

