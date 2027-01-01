# POST /inventory/add/:id

Receives more units of a counted item. Needs `inventory.stock.add`.

### Receive 3

```http
POST http://127.0.0.1:23100/inventory/add/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d71f1ccd-3889-43fe-a675-3d91693bdb1c

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-HVNXbwlb1Ria9f6LuR6RT0HPNy4"
date: Tue, 29 Dec 2026 12:14:22 GMT

{
  "id": "263640785369436160",
  "variantId": "73",
  "onHand": 8,
  "allocated": 0,
  "sellable": 8,
  "damaged": 0,
  "lowQuantity": 2,
  "price": 900
}
```

### The same Idempotency-Key and body again: counted once

```http
POST http://127.0.0.1:23100/inventory/add/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d71f1ccd-3889-43fe-a675-3d91693bdb1c

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-HVNXbwlb1Ria9f6LuR6RT0HPNy4"
date: Tue, 29 Dec 2026 12:14:22 GMT

{
  "id": "263640785369436160",
  "variantId": "73",
  "onHand": 8,
  "allocated": 0,
  "sellable": 8,
  "damaged": 0,
  "lowQuantity": 2,
  "price": 900
}
```

### The same key with another body: 422

```http
POST http://127.0.0.1:23100/inventory/add/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d71f1ccd-3889-43fe-a675-3d91693bdb1c

{
  "quantity": 4
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Tue, 29 Dec 2026 12:14:22 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### Receive 2 that were already paid for, at the saved price

```http
POST http://127.0.0.1:23100/inventory/add/263640787932155904
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 80d37658-7b6a-4d64-ac80-25bc5138f652

{
  "quantity": 2,
  "isAlreadyPaid": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7d-5Cv5903IHF+vfrkWdy7O+ALBbJU"
date: Tue, 29 Dec 2026 12:14:22 GMT

{
  "id": "263640787932155904",
  "variantId": "76",
  "onHand": 6,
  "allocated": 0,
  "sellable": 6,
  "damaged": 0,
  "lowQuantity": null,
  "price": 700
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/add/263640783490387968
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 28af4466-f314-4947-bcc8-7c381d067437

{
  "quantity": 1
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Tue, 29 Dec 2026 12:14:22 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/add/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d7f941a4-5d8c-4238-ae17-2abd724b6c5a

{
  "quantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Tue, 29 Dec 2026 12:14:22 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/add/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d673f9cf-8347-4708-aa4f-c3b5f28efcfe

{
  "quantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8b-wgQJLY4WGEYJ020njb0wzFTSGsM"
date: Tue, 29 Dec 2026 12:14:24 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T12:14:24.857Z",
  "path": "/inventory/add/263640785369436160"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/add/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 894378c6-e7cd-4e16-bf64-76e75ebfced5

{
  "quantity": 1
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-G3nWcRQKncPFBygTo6hdY8SqPew"
date: Tue, 29 Dec 2026 12:14:25 GMT

{
  "id": "263640785369436160",
  "variantId": "73"
}
```

