# PATCH /inventory/:id

Changes the buy price (`inventory.buy-prices.edit`) or the low level (`inventory.low-stock.edit`). No Idempotency-Key: the same body again changes nothing.

### Set the price and the low level

```http
PATCH http://127.0.0.1:23100/inventory/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "price": 1100,
  "lowQuantity": 4
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7b-1V5ERVmqmRZZ0liPEKNrS7Hzhoo"
date: Tue, 29 Dec 2026 12:14:23 GMT

{
  "id": "263640785369436160",
  "variantId": "73",
  "onHand": 6,
  "allocated": 0,
  "sellable": 6,
  "damaged": 0,
  "lowQuantity": 4,
  "price": 1100
}
```

### Nothing to change: 422

```http
PATCH http://127.0.0.1:23100/inventory/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"62-by0Kk8igS+iK5+O6c3C6Zp3A2H4"
date: Tue, 29 Dec 2026 12:14:23 GMT

{
  "statusCode": 422,
  "code": "inventory.invalid-input",
  "message": "Some of the details are not valid."
}
```

### Another business names the item: 404

```http
PATCH http://127.0.0.1:23100/inventory/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lowQuantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Tue, 29 Dec 2026 12:14:23 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
PATCH http://127.0.0.1:23100/inventory/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lowQuantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"87-k/RBM66NBXb43mvVWIe/yHZWdSo"
date: Tue, 29 Dec 2026 12:14:24 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T12:14:24.945Z",
  "path": "/inventory/263640785369436160"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
PATCH http://127.0.0.1:23100/inventory/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lowQuantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-G3nWcRQKncPFBygTo6hdY8SqPew"
date: Tue, 29 Dec 2026 12:14:26 GMT

{
  "id": "263640785369436160",
  "variantId": "73"
}
```

### The same member sets a price, without inventory.buy-prices.edit: 403

```http
PATCH http://127.0.0.1:23100/inventory/263640785369436160
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "price": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"87-9y5UqydBy134StjMfWYXc8roecw"
date: Tue, 29 Dec 2026 12:14:26 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T12:14:26.201Z",
  "path": "/inventory/263640785369436160"
}
```

