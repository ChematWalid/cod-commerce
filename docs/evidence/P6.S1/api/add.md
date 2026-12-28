# POST /inventory/add/:id

Receives more units of a counted item. Needs `inventory.stock.add`.

### Receive 3

```http
POST http://127.0.0.1:23100/inventory/add/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 7c539778-7e8e-4ee0-af78-ef5879e48230

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-a36qdemrbCcRUZ2pGQmk87WCAfM"
date: Mon, 28 Dec 2026 13:50:39 GMT

{
  "id": "263302628950147072",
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
POST http://127.0.0.1:23100/inventory/add/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 7c539778-7e8e-4ee0-af78-ef5879e48230

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-a36qdemrbCcRUZ2pGQmk87WCAfM"
date: Mon, 28 Dec 2026 13:50:39 GMT

{
  "id": "263302628950147072",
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
POST http://127.0.0.1:23100/inventory/add/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 7c539778-7e8e-4ee0-af78-ef5879e48230

{
  "quantity": 4
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Mon, 28 Dec 2026 13:50:39 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/add/263302627100459008
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 00cf2ef3-6a8a-4702-a6a2-4b2f2f4b01c2

{
  "quantity": 1
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Mon, 28 Dec 2026 13:50:39 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/add/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 06d44fdf-8f78-4b32-877f-9e9b6fcd2b9d

{
  "quantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Mon, 28 Dec 2026 13:50:39 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/add/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 99304bc6-ca6b-42f5-9fad-823eea7b7e8a

{
  "quantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8b-lC4uCjd05EwOMSFsvdKrR77xIDw"
date: Mon, 28 Dec 2026 13:50:41 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T13:50:41.583Z",
  "path": "/inventory/add/263302628950147072"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/add/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 58dba37f-e0d8-47bb-ba6a-de5de858ee96

{
  "quantity": 1
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-raWTZQsSeCAgynmK1dA8P4fjsLg"
date: Mon, 28 Dec 2026 13:50:42 GMT

{
  "id": "263302628950147072",
  "variantId": "69"
}
```

