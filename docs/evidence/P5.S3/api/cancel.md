# POST /orders/returns/:id/cancel

### Cancelled

```http
POST http://localhost:3100/orders/returns/261737671603257344/cancel
cookie: [REDACTED]
vendure-token: [REDACTED]
content-type: application/json

{}

HTTP 200
content-type: application/json; charset=utf-8

{
  "id": "261737671603257344"
}
```
