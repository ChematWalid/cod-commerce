# Exception rules: GET, POST, PUT and DELETE /orders/assignment-rules, PUT /orders/assignment-rules/reorder

Up to 50 rules, tried in order, first match wins (D4406): each a name, on or off, conditions that must all hold (stores, wilayas, sources, total above) and one or more targets, who are administrator ids from the summary's members. Reads need `orders.view`, writes `store.settings.edit`. A store or target outside the business is 422 (`distribution.assignment-store-unknown`, `distribution.assignment-target-unknown`); another business's rule is 404.

### Before any rule: empty

```http
GET http://127.0.0.1:23100/orders/assignment-rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"
date: Sun, 20 Dec 2026 09:42:13 GMT

[]
```

### Create: orders above 6,000 DZD go to Karim (201, position 0)

```http
POST http://127.0.0.1:23100/orders/assignment-rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Big orders to Karim",
  "enabled": true,
  "conditions": {
    "totalAbove": 6000
  },
  "targetIds": [
    "10"
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"88-LHEE+z0hHN1vbHkz/NRyXyR8Qas"
date: Sun, 20 Dec 2026 09:42:14 GMT

{
  "name": "Big orders to Karim",
  "enabled": true,
  "conditions": {
    "totalAbove": 6000
  },
  "targetIds": [
    "10"
  ],
  "id": "<RULE_BIG>",
  "position": 0
}
```

### Create: Algiers orders to the clerk, switched off (201, position 1)

```http
POST http://127.0.0.1:23100/orders/assignment-rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Algiers orders to the clerk",
  "enabled": false,
  "conditions": {
    "wilayaCodes": [
      "16"
    ]
  },
  "targetIds": [
    "5"
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"93-qbKRgfO4ak68S2VQKhHpBUS128Q"
date: Sun, 20 Dec 2026 09:42:14 GMT

{
  "name": "Algiers orders to the clerk",
  "enabled": false,
  "conditions": {
    "wilayaCodes": [
      "16"
    ]
  },
  "targetIds": [
    "5"
  ],
  "id": "<RULE_ALGIERS>",
  "position": 1
}
```

### Create: a temporary rule on the English store (201, position 2)

```http
POST http://127.0.0.1:23100/orders/assignment-rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Temporary rule",
  "enabled": true,
  "conditions": {
    "storeIds": [
      "<STORE_EN>"
    ]
  },
  "targetIds": [
    "2"
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"92-9k8pG8+xTphJi4W0JRuhUoPUA9U"
date: Sun, 20 Dec 2026 09:42:14 GMT

{
  "name": "Temporary rule",
  "enabled": true,
  "conditions": {
    "storeIds": [
      "<STORE_EN>"
    ]
  },
  "targetIds": [
    "2"
  ],
  "id": "<RULE_TEMP>",
  "position": 2
}
```

### Create with another business's store: 422 assignment-store-unknown

```http
POST http://127.0.0.1:23100/orders/assignment-rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Foreign store",
  "enabled": true,
  "conditions": {
    "storeIds": [
      "<STORE_SECOND>"
    ]
  },
  "targetIds": [
    "2"
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"8f-Ukn9TWm4ieb5CEwrWnIMcXSKWPk"
date: Sun, 20 Dec 2026 09:42:14 GMT

{
  "statusCode": 422,
  "code": "distribution.assignment-store-unknown",
  "message": "Choose stores of your business.",
  "path": "/orders/assignment-rules"
}
```

### Create with another business's member as target: 422 assignment-target-unknown

```http
POST http://127.0.0.1:23100/orders/assignment-rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Foreign target",
  "enabled": true,
  "conditions": {
    "totalAbove": 1
  },
  "targetIds": [
    "3"
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"94-TnxKgBdmLNCK2hb0QXAk2PbXptE"
date: Sun, 20 Dec 2026 09:42:14 GMT

{
  "statusCode": 422,
  "code": "distribution.assignment-target-unknown",
  "message": "Choose active members of your team.",
  "path": "/orders/assignment-rules"
}
```

### Create with no condition: 422 invalid-input

```http
POST http://127.0.0.1:23100/orders/assignment-rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "No condition",
  "enabled": true,
  "conditions": {},
  "targetIds": [
    "2"
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"87-zVJAmMj+Q9EHJb9mJLpsr6NxfyE"
date: Sun, 20 Dec 2026 09:42:15 GMT

{
  "statusCode": 422,
  "code": "distribution.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/assignment-rules"
}
```

### Update: the second rule renamed and sent to the owner, still off (the place is kept)

```http
PUT http://127.0.0.1:23100/orders/assignment-rules/<RULE_ALGIERS>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Algiers desk orders to the owner",
  "enabled": false,
  "conditions": {
    "wilayaCodes": [
      "16"
    ]
  },
  "targetIds": [
    "2"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"98-oD5vZ96aDdB0VWOBntjRErV4zrw"
date: Sun, 20 Dec 2026 09:42:15 GMT

{
  "name": "Algiers desk orders to the owner",
  "enabled": false,
  "conditions": {
    "wilayaCodes": [
      "16"
    ]
  },
  "targetIds": [
    "2"
  ],
  "id": "<RULE_ALGIERS>",
  "position": 1
}
```

### Reorder: the Algiers rule first (200, the new order)

```http
PUT http://127.0.0.1:23100/orders/assignment-rules/reorder
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "<RULE_ALGIERS>",
    "<RULE_BIG>",
    "<RULE_TEMP>"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1b6-Jk2IUFMW1oSvaMK7FKmQyu5gs0U"
date: Sun, 20 Dec 2026 09:42:15 GMT

[
  {
    "name": "Algiers desk orders to the owner",
    "enabled": false,
    "conditions": {
      "wilayaCodes": [
        "16"
      ]
    },
    "targetIds": [
      "2"
    ],
    "id": "<RULE_ALGIERS>",
    "position": 0
  },
  {
    "name": "Big orders to Karim",
    "enabled": true,
    "conditions": {
      "totalAbove": 6000
    },
    "targetIds": [
      "10"
    ],
    "id": "<RULE_BIG>",
    "position": 1
  },
  {
    "name": "Temporary rule",
    "enabled": true,
    "conditions": {
      "storeIds": [
        "<STORE_EN>"
      ]
    },
    "targetIds": [
      "2"
    ],
    "id": "<RULE_TEMP>",
    "position": 2
  }
]
```

### Reorder with a missing id: 422 assignment-rule-order-mismatch

```http
PUT http://127.0.0.1:23100/orders/assignment-rules/reorder
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "<RULE_BIG>"
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"b0-3Gus+dwfmNJZTHkFz/5TR8DhDjA"
date: Sun, 20 Dec 2026 09:42:15 GMT

{
  "statusCode": 422,
  "code": "distribution.assignment-rule-order-mismatch",
  "message": "The rules changed meanwhile. Reload and try again.",
  "path": "/orders/assignment-rules/reorder"
}
```

### Delete the temporary rule: 204 and no body

```http
DELETE http://127.0.0.1:23100/orders/assignment-rules/<RULE_TEMP>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 204 No Content
date: Sun, 20 Dec 2026 09:42:15 GMT
```

### Delete it again: 404 assignment-rule-not-found

```http
DELETE http://127.0.0.1:23100/orders/assignment-rules/<RULE_TEMP>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"93-WD9b7LGlckxdVLUZI1V47w/p8Vs"
date: Sun, 20 Dec 2026 09:42:15 GMT

{
  "statusCode": 404,
  "code": "distribution.assignment-rule-not-found",
  "message": "Rule not found.",
  "path": "/orders/assignment-rules/<RULE_TEMP>"
}
```

### Put the big-orders rule back first (reorder)

```http
PUT http://127.0.0.1:23100/orders/assignment-rules/reorder
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "<RULE_BIG>",
    "<RULE_ALGIERS>"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"123-HjFd1H2l8FQxmLGoQyBtj7a99F0"
date: Sun, 20 Dec 2026 09:42:15 GMT

[
  {
    "name": "Big orders to Karim",
    "enabled": true,
    "conditions": {
      "totalAbove": 6000
    },
    "targetIds": [
      "10"
    ],
    "id": "<RULE_BIG>",
    "position": 0
  },
  {
    "name": "Algiers desk orders to the owner",
    "enabled": false,
    "conditions": {
      "wilayaCodes": [
        "16"
      ]
    },
    "targetIds": [
      "2"
    ],
    "id": "<RULE_ALGIERS>",
    "position": 1
  }
]
```

### The rules as the page lists them: two, in order

```http
GET http://127.0.0.1:23100/orders/assignment-rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"123-HjFd1H2l8FQxmLGoQyBtj7a99F0"
date: Sun, 20 Dec 2026 09:42:16 GMT

[
  {
    "name": "Big orders to Karim",
    "enabled": true,
    "conditions": {
      "totalAbove": 6000
    },
    "targetIds": [
      "10"
    ],
    "id": "<RULE_BIG>",
    "position": 0
  },
  {
    "name": "Algiers desk orders to the owner",
    "enabled": false,
    "conditions": {
      "wilayaCodes": [
        "16"
      ]
    },
    "targetIds": [
      "2"
    ],
    "id": "<RULE_ALGIERS>",
    "position": 1
  }
]
```

