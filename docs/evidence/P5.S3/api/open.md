# POST /orders/:id/returns

### A return opened by mistake

```http
POST http://localhost:3100/orders/261713940734541824/returns
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{
  "items": [
    {
      "itemId": "261713940738736128",
      "quantity": 1
    }
  ]
}

HTTP 201
content-type: application/json; charset=utf-8

{
  "id": "261713948720496640"
}
```

### A return of one unit

```http
POST http://localhost:3100/orders/261713940734541824/returns
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{
  "items": [
    {
      "itemId": "261713940738736128",
      "quantity": 1
    }
  ]
}

HTTP 201
content-type: application/json; charset=utf-8

{
  "id": "261713948946989056"
}
```

### Another return of the same order

```http
POST http://localhost:3100/orders/261713940734541824/returns
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{
  "items": [
    {
      "itemId": "261713940742930432",
      "quantity": 1
    }
  ]
}

HTTP 201
content-type: application/json; charset=utf-8

{
  "id": "261713949756489728"
}
```
