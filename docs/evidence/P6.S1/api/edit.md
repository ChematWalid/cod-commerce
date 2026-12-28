# PATCH /inventory/:id

Changes the buy price (`inventory.buy-prices.edit`) or the low level (`inventory.low-stock.edit`). No Idempotency-Key: the same body again changes nothing.

### Set the price and the low level

```http
PATCH http://127.0.0.1:23100/inventory/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "price": 1100,
  "lowQuantity": 4
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7b-OAED9WZfg+i/TKc4Hwe5JNThmw4"
date: Mon, 28 Dec 2026 13:50:40 GMT

{
  "id": "263302628950147072",
  "variantId": "69",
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
PATCH http://127.0.0.1:23100/inventory/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"62-by0Kk8igS+iK5+O6c3C6Zp3A2H4"
date: Mon, 28 Dec 2026 13:50:40 GMT

{
  "statusCode": 422,
  "code": "inventory.invalid-input",
  "message": "Some of the details are not valid."
}
```

### Another business names the item: 404

```http
PATCH http://127.0.0.1:23100/inventory/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lowQuantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Mon, 28 Dec 2026 13:50:40 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
PATCH http://127.0.0.1:23100/inventory/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lowQuantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"87-FL/6m6etxoVPi9KXZE7TqyXRYjA"
date: Mon, 28 Dec 2026 13:50:41 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T13:50:41.674Z",
  "path": "/inventory/263302628950147072"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
PATCH http://127.0.0.1:23100/inventory/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lowQuantity": 3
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

### The same member sets a price, without inventory.buy-prices.edit: 403

```http
PATCH http://127.0.0.1:23100/inventory/263302628950147072
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "price": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"87-cHSeLRdJvubHj2RDvhvQLK+qBmQ"
date: Mon, 28 Dec 2026 13:50:42 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T13:50:42.889Z",
  "path": "/inventory/263302628950147072"
}
```

