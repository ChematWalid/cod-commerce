# POST /inventory/missing/:id/settle

Says what happened to missing units: back in stock, damaged or written off. Needs `inventory.missing.settle` and `inventory.missing.view`. `seen` is the open count the member saw.

### One of three was found

```http
POST http://127.0.0.1:23100/inventory/missing/<MISSING_SETTLED>/settle
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 304e305b-cd09-43a6-be07-9b94b2a8eb9c

{
  "from": "missing",
  "outcome": "restock",
  "quantity": 1,
  "seen": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"36-w5NBejgN6nhIr5N//wtXlHmZ+hY"
date: Fri, 01 Jan 2027 13:04:47 GMT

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
Idempotency-Key: 304e305b-cd09-43a6-be07-9b94b2a8eb9c

{
  "from": "missing",
  "outcome": "restock",
  "quantity": 1,
  "seen": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"36-w5NBejgN6nhIr5N//wtXlHmZ+hY"
date: Fri, 01 Jan 2027 13:04:47 GMT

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
Idempotency-Key: b1152385-8366-46ef-b7f6-f2a6209f88a4

{
  "from": "missing",
  "outcome": "restock",
  "quantity": 1,
  "seen": 3
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"82-HRANw5oXl0zZdE6zgUvuFt13iC8"
date: Fri, 01 Jan 2027 13:04:47 GMT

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
Idempotency-Key: 98d19dfb-59c1-4496-9d1d-56fc386eed5e

{
  "from": "missing",
  "outcome": "restock",
  "quantity": 3,
  "seen": 2
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"62-by0Kk8igS+iK5+O6c3C6Zp3A2H4"
date: Fri, 01 Jan 2027 13:04:47 GMT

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
Idempotency-Key: 11fe85b8-fc97-46cb-b14e-ab9642be1f18

{
  "from": "missing",
  "outcome": "written-off",
  "quantity": 2,
  "seen": 2
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"36-J8u8Sejhe7WWxhZA2HO6ZoZiTdE"
date: Fri, 01 Jan 2027 13:04:47 GMT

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
Idempotency-Key: e68cf48b-f70b-4b8f-87b5-6e78b65a3e15

{
  "from": "written-off",
  "outcome": "damaged",
  "quantity": 1,
  "seen": 2
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"36-sqU5AeRgJCD61mIzmZnMPn6mp94"
date: Fri, 01 Jan 2027 13:04:47 GMT

{
  "id": "<MISSING_SETTLED>",
  "missing": 0,
  "writtenOff": 1
}
```

### The movements of the product

```http
GET http://127.0.0.1:23100/inventory/history?variantId=129
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"da7-nWymA4U55EDzO1L9dWtQMfZQnj8"
date: Fri, 01 Jan 2027 13:04:47 GMT

{
  "items": [
    {
      "id": "264740641202769920",
      "storeId": "<STORE_DEMO>",
      "productId": "93",
      "variantId": "129",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "missing_damaged",
      "bucket": "damaged",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-01T13:04:47.506Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000028",
        "parcelId": "264740621539872770",
        "returnId": "264740633573326848"
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "264740641190187008",
      "storeId": "<STORE_DEMO>",
      "productId": "93",
      "variantId": "129",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "missing_written_off",
      "bucket": "carrier",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-01T13:04:47.503Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000028",
        "parcelId": "264740621539872770",
        "returnId": "264740633573326848"
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "264740640594595840",
      "storeId": "<STORE_DEMO>",
      "productId": "93",
      "variantId": "129",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "missing_written_off",
      "bucket": "carrier",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-01T13:04:47.361Z",
      "quantity": 2,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000028",
        "parcelId": "264740621539872770",
        "returnId": "264740633573326848"
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "264740639550214144",
      "storeId": "<STORE_DEMO>",
      "productId": "93",
      "variantId": "129",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "missing_found",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-01T13:04:47.112Z",
      "quantity": 1,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000028",
        "parcelId": "264740621539872770",
        "returnId": "264740633573326848"
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "264740634101813248",
      "storeId": "<STORE_DEMO>",
      "productId": "93",
      "variantId": "129",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "return_missing",
      "bucket": "carrier",
      "direction": "none",
      "note": null,
      "recordedAt": "2027-01-01T13:04:45.813Z",
      "quantity": 3,
      "member": null,
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000028",
        "parcelId": "264740621539872770",
        "returnId": "264740633573326848"
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "264740622798159872",
      "storeId": "<STORE_DEMO>",
      "productId": "93",
      "variantId": "129",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "order_dispatched",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-01T13:04:43.118Z",
      "quantity": 3,
      "member": null,
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000028",
        "parcelId": "264740621539872770",
        "returnId": null
      },
      "price": 900,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "264740616594788352",
      "storeId": "<STORE_DEMO>",
      "productId": "93",
      "variantId": "129",
      "itemName": "Synthetic belt",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "recordedAt": "2027-01-01T13:04:41.639Z",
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
    "startCursor": "2027-01-01T13:04:47.506Z_264740641202769920",
    "endCursor": "2027-01-01T13:04:41.639Z_264740616594788352",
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
Idempotency-Key: 673cb757-cd9d-409a-95cb-3787420ed374

{
  "from": "written-off",
  "outcome": "restock",
  "quantity": 1,
  "seen": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"9b-jEA8DIBD7OjYUIlI5uzr+RWFx+I"
date: Fri, 01 Jan 2027 13:04:47 GMT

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
Idempotency-Key: f8ce7ba3-ef1a-404d-a488-8dcb97ec2e90

{
  "from": "written-off",
  "outcome": "restock",
  "quantity": 1,
  "seen": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"96-epE9HCpo4wc2Wo2Uetw1GGNwneY"
date: Fri, 01 Jan 2027 13:04:48 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T13:04:48.270Z",
  "path": "/inventory/missing/<MISSING_SETTLED>/settle"
}
```

