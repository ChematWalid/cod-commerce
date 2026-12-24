# GET /orders/returns/counts

### The counts of the views

```http
GET http://localhost:3100/orders/returns/counts
cookie: [REDACTED]
vendure-token: [REDACTED]

HTTP 200
content-type: application/json; charset=utf-8

[
  {
    "view": "to-process",
    "count": 2,
    "capped": false
  },
  {
    "view": "processed",
    "count": 0,
    "capped": false
  },
  {
    "view": "all",
    "count": 2,
    "capped": false
  }
]
```
