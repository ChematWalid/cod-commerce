# GET /orders/counts

Every tab's count within the query's stores and excluded statuses (D4202), read from the per-store counter, not by scanning the orders; a count above 1000 would answer `capped: true`. The counts equal the rows of each tab (checked below against the list).

### The Arabic store: four tabs

```http
GET http://127.0.0.1:23100/orders/counts?storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"ae-YReTAq7fjPmsu/7jpI3lQCBljD8"
date: Sat, 05 Dec 2026 13:54:45 GMT

[
  {
    "tab": "all",
    "count": 34,
    "capped": false
  },
  {
    "tab": "to-confirm",
    "count": 16,
    "capped": false
  },
  {
    "tab": "callbacks",
    "count": 3,
    "capped": false
  },
  {
    "tab": "ready",
    "count": 7,
    "capped": false
  }
]
```

### Cancelled orders excluded from the All tab

```http
GET http://127.0.0.1:23100/orders/counts?storeIds=254968353691541504&excludedStatuses=canceled
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"ae-GOmxpyRBtfDEPXkdbTlcdNMDzX4"
date: Sat, 05 Dec 2026 13:54:45 GMT

[
  {
    "tab": "all",
    "count": 32,
    "capped": false
  },
  {
    "tab": "to-confirm",
    "count": 16,
    "capped": false
  },
  {
    "tab": "callbacks",
    "count": 3,
    "capped": false
  },
  {
    "tab": "ready",
    "count": 7,
    "capped": false
  }
]
```

### The English store: its 521 pending orders (copies above 500 make its export a job)

```http
GET http://127.0.0.1:23100/orders/counts?storeIds=254968356220706816
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b0-mkDoBuSEUECG3mQMRct6UBy2+Ik"
date: Sat, 05 Dec 2026 13:54:45 GMT

[
  {
    "tab": "all",
    "count": 521,
    "capped": false
  },
  {
    "tab": "to-confirm",
    "count": 521,
    "capped": false
  },
  {
    "tab": "callbacks",
    "count": 0,
    "capped": false
  },
  {
    "tab": "ready",
    "count": 0,
    "capped": false
  }
]
```

