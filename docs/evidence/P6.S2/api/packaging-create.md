# POST /inventory/packages

Adds a packaging. Needs `inventory.packaging.edit`; a first count also needs `inventory.packaging.adjust`, a price `inventory.buy-prices.edit`.

### Add Synthetic carton box

```http
POST http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: eec94347-105b-4b41-b114-bd3c3e4b9c18

{
  "name": "Synthetic carton box",
  "price": 60,
  "lowQuantity": 5,
  "quantity": 50,
  "productIds": [
    "45"
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-Nl8SlWX/5MRnx+aIg1jQxQ4XTWo"
date: Sat, 02 Jan 2027 01:18:03 GMT

{
  "id": "264925173189185536"
}
```

### The same key again: the same packaging

```http
POST http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: eec94347-105b-4b41-b114-bd3c3e4b9c18

{
  "name": "Synthetic carton box",
  "price": 60,
  "lowQuantity": 5,
  "quantity": 50,
  "productIds": [
    "45"
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-Nl8SlWX/5MRnx+aIg1jQxQ4XTWo"
date: Sat, 02 Jan 2027 01:18:03 GMT

{
  "id": "264925173189185536"
}
```

### Add علبة هدايا صغيرة

```http
POST http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 34961db8-31f9-4a3b-ba1f-cfc892b688ba

{
  "name": "علبة هدايا صغيرة",
  "lowQuantity": 10,
  "quantity": 3
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-yQmN4NBZwlDC/bH//GOtzu0b5ns"
date: Sat, 02 Jan 2027 01:18:03 GMT

{
  "id": "264925173864468480"
}
```

### Add Synthetic paper bag

```http
POST http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 09f7fed6-a5bc-4132-87b1-ead10f553589

{
  "name": "Synthetic paper bag",
  "price": 15,
  "quantity": 40,
  "productIds": [
    "45"
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-PGfs8Ry4V1Fnoe1atd+68Z36+0Y"
date: Sat, 02 Jan 2027 01:18:03 GMT

{
  "id": "264925174275510272"
}
```

### Without a name: 422

```http
POST http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: c953cf8b-8fc4-4671-8d20-c4623b10c207

{
  "name": " "
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"62-by0Kk8igS+iK5+O6c3C6Zp3A2H4"
date: Sat, 02 Jan 2027 01:18:03 GMT

{
  "statusCode": 422,
  "code": "inventory.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A first count without inventory.packaging.adjust: 403

```http
POST http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: e8e90293-62b7-4bb1-8014-42b290e70823

{
  "name": "Refused",
  "quantity": 1
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7d-x6OMb1SviKp/FNqXaM8lyPyuCXk"
date: Sat, 02 Jan 2027 01:18:04 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:04.303Z",
  "path": "/inventory/packages"
}
```

### A price without inventory.buy-prices.edit: 403

```http
POST http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: d9f6ddf0-b6fe-4dc1-b852-7ac7e6259ae6

{
  "name": "Refused",
  "price": 5
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7d-6wK8F9W7QX/LgSebaH5gYhlnJc0"
date: Sat, 02 Jan 2027 01:18:04 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:04.339Z",
  "path": "/inventory/packages"
}
```

### A member without the key: 403

```http
POST http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 4812cb34-5495-472f-ac1c-439f71be1280

{
  "name": "Synthetic carton box",
  "price": 60,
  "lowQuantity": 5,
  "quantity": 50,
  "productIds": [
    "45"
  ]
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7d-XN/S0n+hnvub63FYyH97woDa/bo"
date: Sat, 02 Jan 2027 01:18:04 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T01:18:04.927Z",
  "path": "/inventory/packages"
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/packages
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: 5961a4ef-bd7e-4f5d-891b-0d01094daa2e

{
  "name": "Synthetic carton box",
  "price": 60,
  "lowQuantity": 5,
  "quantity": 50,
  "productIds": [
    "45"
  ]
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"79-wysF1tB9wSWjGFX0NXThojTlEpA"
date: Sat, 02 Jan 2027 01:18:04 GMT

{
  "statusCode": 404,
  "code": "inventory.packaging-product-not-found",
  "message": "One of these products is not in this store."
}
```

