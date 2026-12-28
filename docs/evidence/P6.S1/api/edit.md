# PATCH /inventory/:id

Changes the buy price (`inventory.buy-prices.edit`) or the low level (`inventory.low-stock.edit`). No Idempotency-Key: the same body again changes nothing.

### Set the price and the low level

```http
PATCH http://127.0.0.1:23100/inventory/263218771722768384
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "price": 1100,
  "lowQuantity": 4
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7b-sn6hKL/kfrjCu7rRzh90HXVgCdE"
date: Mon, 28 Dec 2026 08:17:27 GMT

{
  "id": "263218771722768384",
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
PATCH http://127.0.0.1:23100/inventory/263218771722768384
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"62-by0Kk8igS+iK5+O6c3C6Zp3A2H4"
date: Mon, 28 Dec 2026 08:17:27 GMT

{
  "statusCode": 422,
  "code": "inventory.invalid-input",
  "message": "Some of the details are not valid."
}
```

### Another business names the item: 404

```http
PATCH http://127.0.0.1:23100/inventory/263218771722768384
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lowQuantity": 1
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Mon, 28 Dec 2026 08:17:27 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
PATCH http://127.0.0.1:23100/inventory/263218771722768384
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lowQuantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"87-oYujY+uVr88sLiLivJ9fyhnV6hE"
date: Mon, 28 Dec 2026 08:17:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T08:17:28.595Z",
  "path": "/inventory/263218771722768384"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
PATCH http://127.0.0.1:23100/inventory/263218771722768384
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "lowQuantity": 3
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2c-10p/yBeFLv+RH3catJ1oEsQplfY"
date: Mon, 28 Dec 2026 08:17:29 GMT

{
  "id": "263218771722768384",
  "variantId": "69"
}
```

### The same member sets a price, without inventory.buy-prices.edit: 403

```http
PATCH http://127.0.0.1:23100/inventory/263218771722768384
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "price": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"87-zK7Bi5k3P6Ns0ZQh01neE0wZqTo"
date: Mon, 28 Dec 2026 08:17:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T08:17:29.829Z",
  "path": "/inventory/263218771722768384"
}
```

