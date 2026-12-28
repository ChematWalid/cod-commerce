# POST /inventory/add/:id

Receives more units of a counted item. Needs `inventory.stock.add`.

### Receive 3

```http
POST http://127.0.0.1:23100/inventory/add/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 164d08f5-eed9-4761-9789-937c09941047

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-aUWD9W5JBoHJ2LYLf88J5UrGGKk"
date: Mon, 28 Dec 2026 10:01:02 GMT

{
  "id": "263244843080220672",
  "variantId": "69",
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
POST http://127.0.0.1:23100/inventory/add/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 164d08f5-eed9-4761-9789-937c09941047

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-aUWD9W5JBoHJ2LYLf88J5UrGGKk"
date: Mon, 28 Dec 2026 10:01:02 GMT

{
  "id": "263244843080220672",
  "variantId": "69",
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
POST http://127.0.0.1:23100/inventory/add/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 164d08f5-eed9-4761-9789-937c09941047

{
  "quantity": 4
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Mon, 28 Dec 2026 10:01:02 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/add/263244841255698432
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 842be96c-2be9-4f62-b7f7-410f8d93905d

{
  "quantity": 1
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Mon, 28 Dec 2026 10:01:02 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/add/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 1b105352-062d-4b94-b444-4ca378d711e6

{
  "quantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Mon, 28 Dec 2026 10:01:02 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/add/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 0d1f4c19-a527-4fc8-a1b8-1e95f52b43ef

{
  "quantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8b-kcS0EWNmdZeUCeimpgEC39Nm3SM"
date: Mon, 28 Dec 2026 10:01:04 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T10:01:04.554Z",
  "path": "/inventory/add/263244843080220672"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/add/263244843080220672
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d22e9c26-7279-440c-8560-1e33c788e764

{
  "quantity": 1
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-KPg5y+OyG38JVZslocEVUhXBeXw"
date: Mon, 28 Dec 2026 10:01:05 GMT

{
  "id": "263244843080220672",
  "variantId": "69"
}
```

