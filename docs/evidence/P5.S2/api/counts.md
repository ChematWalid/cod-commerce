# GET /orders/tracking/counts

Each tab's count within the other filters.

### The five tabs

```http
GET http://127.0.0.1:23100/orders/tracking/counts?storeIds=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"eb-+dteU0vs97CxFlgxxp4ddTbjQGU"

[
  {
    "view": "active",
    "count": 11,
    "capped": false
  },
  {
    "view": "awaiting-validation",
    "count": 1,
    "capped": false
  },
  {
    "view": "on-the-way",
    "count": 7,
    "capped": false
  },
  {
    "view": "delivered",
    "count": 2,
    "capped": false
  },
  {
    "view": "all",
    "count": 14,
    "capped": false
  }
]
```

### The other business's owner: zeros

```http
GET http://127.0.0.1:23100/orders/tracking/counts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"e9-zJJl/Um63TC/OS3545SKH+dCWPk"

[
  {
    "view": "active",
    "count": 0,
    "capped": false
  },
  {
    "view": "awaiting-validation",
    "count": 0,
    "capped": false
  },
  {
    "view": "on-the-way",
    "count": 0,
    "capped": false
  },
  {
    "view": "delivered",
    "count": 0,
    "capped": false
  },
  {
    "view": "all",
    "count": 0,
    "capped": false
  }
]
```

