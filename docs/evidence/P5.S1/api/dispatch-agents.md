# GET /orders/dispatch/agents

The accounts a dispatch can name: id, name and system only, for a member with `orders.dispatch`.

### The two accounts

```http
GET http://127.0.0.1:23100/orders/dispatch/agents
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"9f-/CkqNtzK9wNqkQ9CX6l4h2HVxyk"

[
  {
    "id": "<ACCOUNT_CENTRE>",
    "name": "Centre courier",
    "system": "private-courier"
  },
  {
    "id": "<ACCOUNT_EXPRESS>",
    "name": "48HR 2 Express",
    "system": "private-courier"
  }
]
```

