# POST /spam/rules/backtest

How a draft would have judged the store's recent orders (D4606); it saves nothing. Needs `orders.spam.view`. The answer carries counts and hint codes (the dashboard translates them), never prose. "Kept" means confirmed or scheduled and "lost" cancelled or returned; pending orders are left out. A condition about the device or the in-app browser cannot be replayed on a past order: its index is listed in `skippedConditions` and the `partial` hint says the result covers the others. Fewer than 30 orders is `thin`.

### The saved rule's draft over the 8 recent orders: 3 match (the 5, 6 and 7 pieces); too few orders to judge

```http
POST http://127.0.0.1:23100/spam/rules/backtest
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Big quantity in one wilaya",
  "enabled": true,
  "action": "spam",
  "conditions": [
    {
      "field": "wilaya",
      "op": "in_list",
      "value": [
        16
      ]
    },
    {
      "field": "quantity",
      "op": "gte",
      "value": 5
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"8d-dpaAIdEDIC5iZCncYMa2uyMyl+g"

{
  "sampleSize": 8,
  "matched": 3,
  "decided": 0,
  "keptShare": null,
  "skippedConditions": [],
  "hints": [
    {
      "code": "thin",
      "params": {
        "sampleSize": 8,
        "min": 30
      }
    }
  ]
}
```

### Only 2 orders would match (fewer than 3): the counts are hidden (null) and the hint few-matched says why, so no single buyer can be picked out

```http
POST http://127.0.0.1:23100/spam/rules/backtest
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Six pieces or more",
  "enabled": true,
  "action": "spam",
  "conditions": [
    {
      "field": "quantity",
      "op": "gte",
      "value": 6
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"bd-gsh98a5XycJLhY4a8Md/N/Yr6L0"

{
  "sampleSize": 8,
  "matched": null,
  "decided": null,
  "keptShare": null,
  "skippedConditions": [],
  "hints": [
    {
      "code": "few-matched",
      "params": {
        "min": 3
      }
    },
    {
      "code": "thin",
      "params": {
        "sampleSize": 8,
        "min": 30
      }
    }
  ]
}
```

### A draft with a device condition: that condition cannot be replayed (skippedConditions [0], hint partial)

```http
POST http://127.0.0.1:23100/spam/rules/backtest
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Device and wilaya",
  "enabled": true,
  "action": "spam",
  "conditions": [
    {
      "field": "device_orders",
      "op": "gte",
      "value": {
        "count": 3,
        "window": "24h"
      }
    },
    {
      "field": "wilaya",
      "op": "in_list",
      "value": [
        16
      ]
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b8-gKO5gCTuo+wqHplAA6UDD/jiMSE"

{
  "sampleSize": 8,
  "matched": 8,
  "decided": 0,
  "keptShare": null,
  "skippedConditions": [
    0
  ],
  "hints": [
    {
      "code": "partial",
      "params": {
        "skipped": 1
      }
    },
    {
      "code": "thin",
      "params": {
        "sampleSize": 8,
        "min": 30
      }
    }
  ]
}
```

### An invalid draft is refused the same way as a save: 400

```http
POST http://127.0.0.1:23100/spam/rules/backtest
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Short prefix",
  "enabled": true,
  "action": "flag",
  "conditions": [
    {
      "field": "phone",
      "op": "starts_with",
      "value": [
        "055"
      ]
    }
  ]
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"9c-JKQO4QgK6U0KjwYsS0XxlC9WgHQ"

{
  "code": "spam.invalid-input",
  "fields": [
    "conditions.0.value"
  ],
  "issues": [
    {
      "path": "conditions.0.value",
      "code": "spam.rule.value-too-short",
      "params": {
        "min": 4
      }
    }
  ]
}
```

### The other business's owner: no orders to replay (sampleSize 0)

```http
POST http://127.0.0.1:23100/spam/rules/backtest
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Big quantity in one wilaya",
  "enabled": true,
  "action": "spam",
  "conditions": [
    {
      "field": "wilaya",
      "op": "in_list",
      "value": [
        16
      ]
    },
    {
      "field": "quantity",
      "op": "gte",
      "value": 5
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"8d-yYdhsINJl+N+VgOfKbBVkzyXwMM"

{
  "sampleSize": 0,
  "matched": 0,
  "decided": 0,
  "keptShare": null,
  "skippedConditions": [],
  "hints": [
    {
      "code": "thin",
      "params": {
        "sampleSize": 0,
        "min": 30
      }
    }
  ]
}
```

