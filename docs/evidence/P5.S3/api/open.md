# POST /orders/:id/returns

### A return opened by mistake

```http
POST http://localhost:3100/orders/261737664330334208/returns
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{
  "items": [
    {
      "itemId": "261737664338722816",
      "quantity": 1
    }
  ]
}

HTTP 201
content-type: application/json; charset=utf-8

{
  "id": "261737671603257344"
}
```

### A return of one unit

```http
POST http://localhost:3100/orders/261737664330334208/returns
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{
  "items": [
    {
      "itemId": "261737664338722816",
      "quantity": 1
    }
  ]
}

HTTP 201
content-type: application/json; charset=utf-8

{
  "id": "261737671724892160"
}
```

### Another return of the same order

```http
POST http://localhost:3100/orders/261737664330334208/returns
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{
  "items": [
    {
      "itemId": "261737664342917120",
      "quantity": 1
    }
  ]
}

HTTP 201
content-type: application/json; charset=utf-8

{
  "id": "261737672282734592"
}
```
