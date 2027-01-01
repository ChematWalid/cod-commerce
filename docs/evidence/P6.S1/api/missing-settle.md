# POST /inventory/missing/:id/settle

Says what happened to missing units: back in stock, damaged or written off. Needs `inventory.missing.settle` and `inventory.missing.view`. `seen` is the open count the member saw.

### One of three was found

```http
POST http://127.0.0.1:23100/inventory/missing/<MISSING_SETTLED>/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 3f326f89-0a6d-4684-8fe2-1bfb7c8309d2

{
  "from": "missing",
  "outcome": "restock",
  "quantity": 1,
  "seen": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"36-0EVXyUDAjC7wL9VG63RWKRl2EFc"
date: Tue, 29 Dec 2026 12:36:23 GMT

{
  "id": "<MISSING_SETTLED>",
  "missing": 2,
  "writtenOff": 0
}
```

### The same request again: settled once

```http
POST http://127.0.0.1:23100/inventory/missing/<MISSING_SETTLED>/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 3f326f89-0a6d-4684-8fe2-1bfb7c8309d2

{
  "from": "missing",
  "outcome": "restock",
  "quantity": 1,
  "seen": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"36-0EVXyUDAjC7wL9VG63RWKRl2EFc"
date: Tue, 29 Dec 2026 12:36:23 GMT

{
  "id": "<MISSING_SETTLED>",
  "missing": 2,
  "writtenOff": 0
}
```

### A member who still sees three: 409

```http
POST http://127.0.0.1:23100/inventory/missing/<MISSING_SETTLED>/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: fcdac9f2-9600-4fea-a8ce-5029a1e70204

{
  "from": "missing",
  "outcome": "restock",
  "quantity": 1,
  "seen": 3
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"82-HRANw5oXl0zZdE6zgUvuFt13iC8"
date: Tue, 29 Dec 2026 12:36:23 GMT

{
  "statusCode": 409,
  "code": "inventory.missing-changed",
  "message": "The number of missing units has changed. Check it and try again."
}
```

### More than are open: 422

```http
POST http://127.0.0.1:23100/inventory/missing/<MISSING_SETTLED>/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: b224498f-bb6c-46f0-83a2-88fc4e5d129e

{
  "from": "missing",
  "outcome": "restock",
  "quantity": 3,
  "seen": 2
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"62-by0Kk8igS+iK5+O6c3C6Zp3A2H4"
date: Tue, 29 Dec 2026 12:36:23 GMT

{
  "statusCode": 422,
  "code": "inventory.invalid-input",
  "message": "Some of the details are not valid."
}
```

### The other two are written off

```http
POST http://127.0.0.1:23100/inventory/missing/<MISSING_SETTLED>/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: c750604a-0a88-41f3-8b70-0783ecf2bfd9

{
  "from": "missing",
  "outcome": "written-off",
  "quantity": 2,
  "seen": 2
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"36-AoV++P4cQXtThiGlIfMfn1dw050"
date: Tue, 29 Dec 2026 12:36:23 GMT

{
  "id": "<MISSING_SETTLED>",
  "missing": 0,
  "writtenOff": 2
}
```

### One of them turns up, damaged

```http
POST http://127.0.0.1:23100/inventory/missing/<MISSING_SETTLED>/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 300b5de3-5850-4c3e-b2ca-52545915c695

{
  "from": "written-off",
  "outcome": "damaged",
  "quantity": 1,
  "seen": 2
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"36-9DAKVZsZtZ5yUgw7BGv7jTdwc6Y"
date: Tue, 29 Dec 2026 12:36:24 GMT

{
  "id": "<MISSING_SETTLED>",
  "missing": 0,
  "writtenOff": 1
}
```

### The movements of the product

```http
GET http://127.0.0.1:23100/inventory/history?variantId=124
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"da7-kNjQRrRieV7i3baepD96sktSXFU"
date: Tue, 29 Dec 2026 12:36:24 GMT

{
  "items": [
    {
      "id": "263646332764295168",
      "storeId": "<STORE_DEMO>",
      "productId": "88",
      "variantId": "124",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "missing_damaged",
      "bucket": "damaged",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:36:24.043Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000023",
        "parcelId": "263646306105298946",
        "returnId": "263646320181379072"
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263646332751712256",
      "storeId": "<STORE_DEMO>",
      "productId": "88",
      "variantId": "124",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "missing_written_off",
      "bucket": "carrier",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:36:24.040Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000023",
        "parcelId": "263646306105298946",
        "returnId": "263646320181379072"
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263646332181286912",
      "storeId": "<STORE_DEMO>",
      "productId": "88",
      "variantId": "124",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "missing_written_off",
      "bucket": "carrier",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T12:36:23.904Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000023",
        "parcelId": "263646306105298946",
        "returnId": "263646320181379072"
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263646330314821632",
      "storeId": "<STORE_DEMO>",
      "productId": "88",
      "variantId": "124",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "missing_found",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:36:23.459Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000023",
        "parcelId": "263646306105298946",
        "returnId": "263646320181379072"
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263646321041215488",
      "storeId": "<STORE_DEMO>",
      "productId": "88",
      "variantId": "124",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "return_missing",
      "bucket": "carrier",
      "direction": "none",
      "note": null,
      "recordedAt": "2026-12-29T12:36:21.248Z",
      "quantity": 3,
      "member": null,
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000023",
        "parcelId": "263646306105298946",
        "returnId": "263646320181379072"
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263646308294721536",
      "storeId": "<STORE_DEMO>",
      "productId": "88",
      "variantId": "124",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2026-12-29T12:36:18.209Z",
      "quantity": 3,
      "member": null,
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000023",
        "parcelId": "263646306105298946",
        "returnId": null
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "263646298094178304",
      "storeId": "<STORE_DEMO>",
      "productId": "88",
      "variantId": "124",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2026-12-29T12:36:15.777Z",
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
    "startCursor": "2026-12-29T12:36:24.043Z_263646332764295168",
    "endCursor": "2026-12-29T12:36:15.777Z_263646298094178304",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/missing/<MISSING_SETTLED>/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: df597090-d369-4486-bbb4-7c56631f747b

{
  "from": "written-off",
  "outcome": "restock",
  "quantity": 1,
  "seen": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"9b-jEA8DIBD7OjYUIlI5uzr+RWFx+I"
date: Tue, 29 Dec 2026 12:36:24 GMT

{
  "statusCode": 404,
  "code": "inventory.missing-not-found",
  "message": "These missing units were not found. Their return may have been undone. Reload the page."
}
```

### A member who may only see them: 403

```http
POST http://127.0.0.1:23100/inventory/missing/<MISSING_SETTLED>/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: f006ee68-90c5-4980-aa1c-9fce1214b570

{
  "from": "written-off",
  "outcome": "restock",
  "quantity": 1,
  "seen": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"96-YGtnH2i17Z0/nkVeAOjbJ8yZXa4"
date: Tue, 29 Dec 2026 12:36:25 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T12:36:25.220Z",
  "path": "/inventory/missing/<MISSING_SETTLED>/settle"
}
```

