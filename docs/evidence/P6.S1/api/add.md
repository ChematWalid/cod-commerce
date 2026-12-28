# POST /inventory/add/:id

Receives more units of a counted item. Needs `inventory.stock.add`.

### Receive 3

```http
POST http://127.0.0.1:23100/inventory/add/263152755802116096
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e08b6693-9a79-4a2e-889f-c44ca6eadbc0

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-od/LD8x+DpXF2DlSB+dKHJLfDFM"
date: Mon, 28 Dec 2026 03:55:06 GMT

{
  "id": "263152755802116096",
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
POST http://127.0.0.1:23100/inventory/add/263152755802116096
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e08b6693-9a79-4a2e-889f-c44ca6eadbc0

{
  "quantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7a-od/LD8x+DpXF2DlSB+dKHJLfDFM"
date: Mon, 28 Dec 2026 03:55:06 GMT

{
  "id": "263152755802116096",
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
POST http://127.0.0.1:23100/inventory/add/263152755802116096
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e08b6693-9a79-4a2e-889f-c44ca6eadbc0

{
  "quantity": 4
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Mon, 28 Dec 2026 03:55:06 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### More units than can be counted: 422

```http
POST http://127.0.0.1:23100/inventory/add/263152754187309056
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 80a12f14-65c8-476a-a15a-434271a100ec

{
  "quantity": 1
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"69-QvkfUN9s7yKa4n8rns0DLGp7Jhk"
date: Mon, 28 Dec 2026 03:55:07 GMT

{
  "statusCode": 422,
  "code": "inventory.total-too-large",
  "message": "That is more units than can be counted."
}
```

### Another business names the item: 404

```http
POST http://127.0.0.1:23100/inventory/add/263152755802116096
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 05ef5549-4d67-426a-82cb-ab50b6bc23c5

{
  "quantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Mon, 28 Dec 2026 03:55:07 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/add/263152755802116096
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: facc5bd8-ee5e-4a15-9ae9-090a3e970e1a

{
  "quantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8b-VnSaW0k1ambrm+k43EZwmxhrU0U"
date: Mon, 28 Dec 2026 03:55:08 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T03:55:08.838Z",
  "path": "/inventory/add/263152755802116096"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/add/263152755802116096
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 93dad67b-78d6-423a-8cb1-12de72ee10d5

{
  "quantity": 1
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-seBqM0Y+Y93bs4jCxKTtAhmwDik"
date: Mon, 28 Dec 2026 03:55:09 GMT

{
  "id": "263152755802116096",
  "variantId": "69"
}
```

