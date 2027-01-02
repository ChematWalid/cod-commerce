# POST /inventory/batch

Starts counting variants, or receives more of a counted one. Needs `inventory.stock.add`; a price also `inventory.buy-prices.edit`, a low level also `inventory.low-stock.edit`.

### Start counting two variants

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 2a987857-5e1d-4464-8a1e-3e0f5d696a76

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 5,
      "price": 900,
      "lowQuantity": 2
    },
    {
      "variantId": "74",
      "quantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-D5JjZDc75focKEKSSBlj2aYngeo"
date: Fri, 01 Jan 2027 12:46:25 GMT

{
  "items": [
    {
      "id": "264736020732317696",
      "variantId": "73",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "264736020816203776",
      "variantId": "74",
      "onHand": 0,
      "allocated": 0,
      "sellable": 0,
      "damaged": 0,
      "lowQuantity": null,
      "price": null
    }
  ]
}
```

### The same Idempotency-Key and body again: counted once

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 2a987857-5e1d-4464-8a1e-3e0f5d696a76

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 5,
      "price": 900,
      "lowQuantity": 2
    },
    {
      "variantId": "74",
      "quantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-D5JjZDc75focKEKSSBlj2aYngeo"
date: Fri, 01 Jan 2027 12:46:26 GMT

{
  "items": [
    {
      "id": "264736020732317696",
      "variantId": "73",
      "onHand": 5,
      "allocated": 0,
      "sellable": 5,
      "damaged": 0,
      "lowQuantity": 2,
      "price": 900
    },
    {
      "id": "264736020816203776",
      "variantId": "74",
      "onHand": 0,
      "allocated": 0,
      "sellable": 0,
      "damaged": 0,
      "lowQuantity": null,
      "price": null
    }
  ]
}
```

### The same key with another body: 422

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 2a987857-5e1d-4464-8a1e-3e0f5d696a76

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 6
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"96-3xZw5L1Yi20yP3j2LJUSgE4qZCs"
date: Fri, 01 Jan 2027 12:46:26 GMT

{
  "statusCode": 422,
  "code": "inventory.idempotency-key-reused",
  "message": "This form was already used for another change. Reload the page and try again."
}
```

### A pack has no stock of its own: 422, the products in it are named

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: c8bc751a-a0b8-4ff8-8edd-2d3c00b69ee8

{
  "inventories": [
    {
      "variantId": "78",
      "quantity": 1
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"df-TLXVqg96RG/uMKbd+I2ztiRccTI"
date: Fri, 01 Jan 2027 12:46:26 GMT

{
  "statusCode": 422,
  "code": "inventory.pack-not-counted",
  "message": "A pack has no stock of its own. Count the products in it.",
  "products": [
    {
      "productId": "46",
      "name": "Synthetic cap"
    },
    {
      "productId": "45",
      "name": "Synthetic shirt"
    }
  ]
}
```

### Goods already paid for: the price is kept, no wallet pays

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e1b1595d-2822-48d0-9b56-b2523eaa1528

{
  "inventories": [
    {
      "variantId": "76",
      "quantity": 4,
      "price": 700
    }
  ],
  "isAlreadyPaid": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"89-EjcQPuRov+ellcomG0hGtKIn2ks"
date: Fri, 01 Jan 2027 12:46:26 GMT

{
  "items": [
    {
      "id": "264736022514896896",
      "variantId": "76",
      "onHand": 4,
      "allocated": 0,
      "sellable": 4,
      "damaged": 0,
      "lowQuantity": null,
      "price": 700
    }
  ]
}
```

### Another business names the variant: 404

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: cdbe00e9-8e47-424d-bf03-4333683fdbfa

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 1
    }
  ]
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"6b-gQ2rUf+WPo0NbDvBGU2VssavLkg"
date: Fri, 01 Jan 2027 12:46:26 GMT

{
  "statusCode": 404,
  "code": "inventory.item-not-found",
  "message": "This product is not counted in this store."
}
```

### A member who may see stock and buy prices, and change nothing: 403

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 5634f6b9-dba0-4d35-8895-bc4cc3f3dd02

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 1
    }
  ]
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7a-uNUQUxMS+jbNzDufMzAmfU4CiPk"
date: Fri, 01 Jan 2027 12:46:28 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T12:46:28.592Z",
  "path": "/inventory/batch"
}
```

### A member with the write keys, without inventory.stock.view and inventory.buy-prices: no price, no levels

```http
POST http://127.0.0.1:23100/inventory/batch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 3323f003-424c-4b2d-8e29-4868c42dba76

{
  "inventories": [
    {
      "variantId": "73",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"38-h66gYYZnKCg0YPg5lbbF0RjV9W4"
date: Fri, 01 Jan 2027 12:46:29 GMT

{
  "items": [
    {
      "id": "264736020732317696",
      "variantId": "73"
    }
  ]
}
```

