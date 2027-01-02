# POST /inventory/adjust/:id, a parcel in doubt

A count answers every question of `GET /inventory/:id/count` in `shipments`. Units that were counted are taken off the number, because they come back by themselves once the parcel was never sent.

### No answer: 409 with the questions, and nothing is written

```http
POST http://127.0.0.1:23100/inventory/adjust/265009235677417472
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 3378d65c-97bd-4e41-831c-a6d81c221202

{
  "delta": 1,
  "reason": "stock_count"
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"131-E0QZ40R/l0miG97XxD8bNauMOfI"
date: Sat, 02 Jan 2027 06:53:43 GMT

{
  "statusCode": 409,
  "code": "inventory.count-unanswered",
  "message": "Say for every unconfirmed parcel whether you counted its units.",
  "count": {
    "questions": [
      {
        "shipmentId": "20",
        "units": 1,
        "orderNumber": "#00000027",
        "packedAt": "2027-01-02T06:52:08.604Z",
        "company": "Elogistia Oran"
      }
    ],
    "awaitingPickup": 2,
    "onHand": 2
  }
}
```

### Three counted, the box is one of them: two stay on the books

```http
POST http://127.0.0.1:23100/inventory/adjust/265009235677417472
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0d4a8119-9e62-4be6-9a25-84825dada5cc

{
  "delta": 1,
  "reason": "stock_count",
  "shipments": [
    {
      "shipmentId": "20",
      "isCounted": true
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"ad-aY7uX3GXTYnI/BD3xvzIwUHnarg"
date: Sat, 02 Jan 2027 06:53:43 GMT

{
  "id": "265009235677417472",
  "variantId": "125",
  "onHand": 2,
  "allocated": 0,
  "sellable": 2,
  "damaged": 0,
  "lowQuantity": 2,
  "price": 900,
  "inDoubt": [
    {
      "units": 1,
      "orderNumber": "#00000027"
    }
  ]
}
```

### Two counted without the box: two

```http
POST http://127.0.0.1:23100/inventory/adjust/265009235677417472
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a123db94-ec5d-43a6-98bc-6b93450ec9cb

{
  "delta": 0,
  "reason": "stock_count",
  "shipments": [
    {
      "shipmentId": "20",
      "isCounted": false
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"ad-aY7uX3GXTYnI/BD3xvzIwUHnarg"
date: Sat, 02 Jan 2027 06:53:43 GMT

{
  "id": "265009235677417472",
  "variantId": "125",
  "onHand": 2,
  "allocated": 0,
  "sellable": 2,
  "damaged": 0,
  "lowQuantity": 2,
  "price": 900,
  "inDoubt": [
    {
      "units": 1,
      "orderNumber": "#00000027"
    }
  ]
}
```

### The history keeps both answers

```http
GET http://127.0.0.1:23100/inventory/history?variantId=125
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"82b-NKPpZ8oH09+OU9Zlfc5c4/Uy3Gs"
date: Sat, 02 Jan 2027 06:53:43 GMT

{
  "items": [
    {
      "id": "265009645909708800",
      "storeId": "<STORE_DEMO>",
      "productId": "91",
      "variantId": "125",
      "packagingId": null,
      "itemName": "Synthetic pan",
      "itemSku": "",
      "kind": "counted",
      "reason": "stock_count",
      "bucket": "shelf",
      "direction": "none",
      "note": null,
      "recordedAt": "2027-01-02T06:53:43.226Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "countedShipments": [
        {
          "order": {
            "id": "<ORDER_RECOUNT>",
            "orderNumber": "#00000027"
          },
          "units": 1,
          "isCounted": false
        }
      ],
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "265009645427363840",
      "storeId": "<STORE_DEMO>",
      "productId": "91",
      "variantId": "125",
      "packagingId": null,
      "itemName": "Synthetic pan",
      "itemSku": "",
      "kind": "counted",
      "reason": "stock_count",
      "bucket": "shelf",
      "direction": "none",
      "note": null,
      "recordedAt": "2027-01-02T06:53:43.111Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "countedShipments": [
        {
          "order": {
            "id": "<ORDER_RECOUNT>",
            "orderNumber": "#00000027"
          },
          "units": 1,
          "isCounted": true
        }
      ],
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "265009240085626880",
      "storeId": "<STORE_DEMO>",
      "productId": "91",
      "variantId": "125",
      "packagingId": null,
      "itemName": "Synthetic pan",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T06:52:06.470Z",
      "quantity": 2,
      "member": null,
      "order": {
        "id": "<ORDER_RECOUNT_SENT>",
        "orderNumber": "#00000028",
        "parcelId": "265009239473262593",
        "returnId": null
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "265009235698388992",
      "storeId": "<STORE_DEMO>",
      "productId": "91",
      "variantId": "125",
      "packagingId": null,
      "itemName": "Synthetic pan",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-02T06:52:05.424Z",
      "quantity": 5,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    }
  ],
  "pageInfo": {
    "startCursor": "2027-01-02T06:53:43.226Z_265009645909708800",
    "endCursor": "2027-01-02T06:52:05.424Z_265009235698388992",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Never sent, said before the count is saved: 409 with the new number

```http
POST http://127.0.0.1:23100/inventory/adjust/265009235677417472
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 51f01073-0fb8-4a1e-8a07-a929d85a86d0

{
  "delta": 1,
  "reason": "stock_count",
  "shipments": [
    {
      "shipmentId": "20",
      "isCounted": true
    }
  ]
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"b9-kszzqi7p8sYGVJXD+WqpKUKIp1A"
date: Sat, 02 Jan 2027 06:53:59 GMT

{
  "statusCode": 409,
  "code": "inventory.count-changed",
  "message": "The stock changed while you were counting. Enter your count again.",
  "count": {
    "questions": [],
    "awaitingPickup": 2,
    "onHand": 3
  }
}
```

