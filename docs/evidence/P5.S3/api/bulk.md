# POST /orders/returns/process

### In bulk

```http
POST http://localhost:3100/orders/returns/process
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{
  "ids": [
    "261713949756489728"
  ],
  "outcome": "restock"
}

HTTP 200
content-type: application/json; charset=utf-8

{
  "results": [
    {
      "id": "261713949756489728",
      "status": "done"
    }
  ]
}
```
