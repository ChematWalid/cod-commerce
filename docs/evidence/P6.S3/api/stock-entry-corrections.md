# POST /inventory/entries/:id/correct

Says how many units of a stock entry really came. The shelf and the wallet change by the difference. Needs `inventory.stock.adjust`.

### Another entry, of 20 units, of which 15 were lost since: 18 are not on the shelf any more, 409

```http
POST http://127.0.0.1:23100/inventory/entries/<ENTRY_OF_20>/correct
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0133713b-7250-459d-8a8a-8789c10f37a1

{
  "recordedAt": "2027-01-02T07:55:41.693Z",
  "units": 2
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"71-aqkx8ANO8oK58UZQMk4Ai8F7bMQ"
date: Sat, 02 Jan 2027 07:55:41 GMT

{
  "statusCode": 409,
  "code": "inventory.not-enough-on-shelf",
  "message": "There are not that many units on the shelf."
}
```

### 100 units were typed, and 10 came

```http
POST http://127.0.0.1:23100/inventory/entries/<ENTRY_OF_100>/correct
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d6996e95-c877-498f-9c70-fa250ccd19fd

{
  "recordedAt": "2027-01-02T07:55:42.110Z",
  "units": 10
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"c-Ie0jQNZrVenI7JJLB6/kV7eGbts"
date: Sat, 02 Jan 2027 07:55:42 GMT

{
  "units": 10
}
```

### The same Idempotency-Key and body again: corrected once

```http
POST http://127.0.0.1:23100/inventory/entries/<ENTRY_OF_100>/correct
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d6996e95-c877-498f-9c70-fa250ccd19fd

{
  "recordedAt": "2027-01-02T07:55:42.110Z",
  "units": 10
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"c-Ie0jQNZrVenI7JJLB6/kV7eGbts"
date: Sat, 02 Jan 2027 07:55:42 GMT

{
  "units": 10
}
```

### The same key with another number: 422

```http
POST http://127.0.0.1:23100/inventory/entries/<ENTRY_OF_100>/correct
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d6996e95-c877-498f-9c70-fa250ccd19fd

{
  "recordedAt": "2027-01-02T07:55:42.110Z",
  "units": 12
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Sat, 02 Jan 2027 07:55:42 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### Another business names the entry: 404

```http
POST http://127.0.0.1:23100/inventory/entries/<ENTRY_OF_100>/correct
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 1651cd1f-345d-4c6b-bf61-c8bad6e389bc

{
  "recordedAt": "2027-01-02T07:55:42.110Z",
  "units": 10
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"73-LDC/EP+ipiFy5S13nvExOtklHT4"
date: Sat, 02 Jan 2027 07:55:42 GMT

{
  "statusCode": 404,
  "code": "inventory.entry-not-found",
  "message": "This entry can’t be corrected. Reload the page."
}
```

### A member without the permission: 403

```http
POST http://127.0.0.1:23100/inventory/entries/<ENTRY_OF_100>/correct
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 80a25fb5-f319-4b28-8c35-22860ec765dc

{
  "recordedAt": "2027-01-02T07:55:42.110Z",
  "units": 10
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"97-fu5DTmb0QmJBX6ATFKKW4ghvLIk"
date: Sat, 02 Jan 2027 07:55:43 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:43.298Z",
  "path": "/inventory/entries/<ENTRY_OF_100>/correct"
}
```

### 50 typed for 5, and the shelf was counted at 15 since: the count stays, only the money is corrected

```http
POST http://127.0.0.1:23100/inventory/entries/<ENTRY_OF_50>/correct
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 13cd8c53-25f3-4e3b-8ddf-9e5520563861

{
  "recordedAt": "2027-01-02T07:55:43.385Z",
  "units": 5
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b-3h4sUo8tWmpTT1uiK73qlLmZIvY"
date: Sat, 02 Jan 2027 07:55:43 GMT

{
  "units": 5
}
```

### The history: 90 units left the shelf for the first correction, none for the second

```http
GET http://127.0.0.1:23100/inventory/history?storeIds=<STORE_DEMO>&variantId=91
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"8ef-pbm6nKmT0rBaifoSmmQVfyHdZLQ"
date: Sat, 02 Jan 2027 07:55:43 GMT

{
  "items": [
    {
      "id": "265025250247311360",
      "storeId": "<STORE_DEMO>",
      "productId": "63",
      "variantId": "91",
      "packagingId": null,
      "itemName": "Synthetic hoodie",
      "itemSku": "",
      "kind": "shelf-unchanged",
      "reason": "entry_corrected",
      "bucket": "shelf",
      "direction": "none",
      "note": null,
      "correctedUnits": -45,
      "recordedAt": "2027-01-02T07:55:43.589Z",
      "quantity": null,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 400,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "265025249995653120",
      "storeId": "<STORE_DEMO>",
      "productId": "63",
      "variantId": "91",
      "packagingId": null,
      "itemName": "Synthetic hoodie",
      "itemSku": "",
      "kind": "units",
      "reason": "stock_count",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "recordedAt": "2027-01-02T07:55:43.530Z",
      "quantity": 45,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 400,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "<ENTRY_OF_50>",
      "storeId": "<STORE_DEMO>",
      "productId": "63",
      "variantId": "91",
      "packagingId": null,
      "itemName": "Synthetic hoodie",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "arrivedUnits": 5,
      "recordedAt": "2027-01-02T07:55:43.385Z",
      "quantity": 50,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 400,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "265025244794716160",
      "storeId": "<STORE_DEMO>",
      "productId": "63",
      "variantId": "91",
      "packagingId": null,
      "itemName": "Synthetic hoodie",
      "itemSku": "",
      "kind": "units",
      "reason": "entry_corrected",
      "bucket": "shelf",
      "direction": "out",
      "note": null,
      "correctedUnits": -90,
      "recordedAt": "2027-01-02T07:55:42.288Z",
      "quantity": 90,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 400,
      "previousPrice": null,
      "isAlreadyPaid": false
    },
    {
      "id": "<ENTRY_OF_100>",
      "storeId": "<STORE_DEMO>",
      "productId": "63",
      "variantId": "91",
      "packagingId": null,
      "itemName": "Synthetic hoodie",
      "itemSku": "",
      "kind": "units",
      "reason": "received",
      "bucket": "shelf",
      "direction": "in",
      "note": null,
      "arrivedUnits": 10,
      "recordedAt": "2027-01-02T07:55:42.110Z",
      "quantity": 100,
      "member": {
        "id": "2",
        "name": "Demo Owner"
      },
      "order": null,
      "price": 400,
      "previousPrice": null,
      "isAlreadyPaid": false
    }
  ],
  "pageInfo": {
    "startCursor": "2027-01-02T07:55:43.589Z_265025250247311360",
    "endCursor": "2027-01-02T07:55:42.110Z_<ENTRY_OF_100>",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### The ledger: 36 000 and 18 000 are back in the wallet, each with the day of its purchase

```http
GET http://127.0.0.1:23100/finance/transactions?types=stock-purchase-correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"378-lv6pXdMz9tt6AJArIWnGHARTG1I"
date: Sat, 02 Jan 2027 07:55:43 GMT

{
  "rows": [
    {
      "id": "265025250318618624",
      "occurredAt": "2027-01-02T07:55:43.589Z",
      "walletId": "<WALLET_CASH>",
      "type": "stock-purchase-correction",
      "amount": 18000,
      "currency": "DZD",
      "groupId": "265025249525895168",
      "storeId": "<STORE_DEMO>",
      "codOrderId": null,
      "carrierAccountId": null,
      "itemName": "Synthetic hoodie",
      "quantity": 45,
      "actorId": null,
      "note": null,
      "correctsPurchaseOf": "2027-01-02T07:55:43.385Z"
    },
    {
      "id": "265025244882800640",
      "occurredAt": "2027-01-02T07:55:42.288Z",
      "walletId": "<WALLET_CASH>",
      "type": "stock-purchase-correction",
      "amount": 36000,
      "currency": "DZD",
      "groupId": "265025244232683520",
      "storeId": "<STORE_DEMO>",
      "codOrderId": null,
      "carrierAccountId": null,
      "itemName": "Synthetic hoodie",
      "quantity": 90,
      "actorId": null,
      "note": null,
      "correctsPurchaseOf": "2027-01-02T07:55:42.110Z"
    }
  ],
  "totals": [
    {
      "currency": "DZD",
      "in": "54000",
      "out": "0",
      "net": "54000"
    }
  ],
  "nextCursor": null,
  "members": {}
}
```

