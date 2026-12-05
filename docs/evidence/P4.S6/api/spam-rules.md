# GET /spam/rules/schema, GET, POST, PUT and DELETE /spam/rules, PUT /spam/rules/order

A store's spam rules (D4600): at most 25 per store, each a name, on or off, one action (`spam` = To Spam, `flag` = Flag as suspicious, `accept` = Always accept) and up to 10 conditions that must all hold. Reads need `orders.spam.view`, writes `orders.spam.manage`; `?storeId=` names the store, else the request's active store. `GET /spam/rules/schema` serves the fields, ops, value types, limits and the ready-made rules the builder renders from (D4601); a field the engine cannot weigh yet carries `available: false` and is refused on save. A refused draft answers 400 `spam.invalid-input` with the `issues` (path, stable code, params), never the values.

### The schema the builder renders from: groups, fields with their ops and value types, limits, and the ready-made rules

```http
GET http://127.0.0.1:23100/spam/rules/schema
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1479-0uHsttu1415j0JVC89HFEitaWuk"

{
  "schema": {
    "groups": [
      "order",
      "history",
      "identity"
    ],
    "fields": [
      {
        "id": "name",
        "group": "order",
        "available": true,
        "pii": true,
        "canHold": true,
        "ops": [
          {
            "op": "contains",
            "value": {
              "type": "text_list",
              "minChars": "minContains"
            }
          },
          {
            "op": "contains_word",
            "value": {
              "type": "text_list",
              "minChars": "minWord"
            }
          }
        ]
      },
      {
        "id": "address",
        "group": "order",
        "available": true,
        "pii": true,
        "canHold": true,
        "ops": [
          {
            "op": "contains",
            "value": {
              "type": "text_list",
              "minChars": "minContains"
            }
          },
          {
            "op": "contains_word",
            "value": {
              "type": "text_list",
              "minChars": "minWord"
            }
          }
        ]
      },
      {
        "id": "phone",
        "group": "order",
        "available": true,
        "pii": true,
        "canHold": true,
        "ops": [
          {
            "op": "in_list",
            "value": {
              "type": "phone_list"
            }
          },
          {
            "op": "starts_with",
            "value": {
              "type": "phone_prefix_list"
            }
          }
        ]
      },
      {
        "id": "wilaya",
        "group": "order",
        "available": true,
        "canHold": true,
        "ops": [
          {
            "op": "in_list",
            "value": {
              "type": "province_list",
              "min": 1,
              "max": 69
            }
          }
        ]
      },
      {
        "id": "product",
        "group": "order",
        "available": false,
        "needs": "variant-to-product lookup at the gate",
        "canHold": true,
        "ops": [
          {
            "op": "has_any",
            "value": {
              "type": "product_list"
            }
          }
        ]
      },
      {
        "id": "quantity",
        "group": "order",
        "available": true,
        "canHold": true,
        "ops": [
          {
            "op": "gte",
            "value": {
              "type": "int",
              "min": 1,
              "max": 1000
            }
          },
          {
            "op": "lte",
            "value": {
              "type": "int",
              "min": 1,
              "max": 1000
            }
          },
          {
            "op": "between",
            "value": {
              "type": "int_range",
              "min": 1,
              "max": 1000
            }
          }
        ]
      },
      {
        "id": "delivery",
        "group": "order",
        "available": true,
        "canHold": true,
        "ops": [
          {
            "op": "is",
            "value": {
              "type": "enum",
              "options": [
                "home",
                "desk"
              ]
            }
          }
        ]
      },
      {
        "id": "source",
        "group": "order",
        "available": true,
        "canHold": true,
        "ops": [
          {
            "op": "in_list",
            "value": {
              "type": "enum_list",
              "options": [
                "facebook",
                "instagram",
                "tiktok",
                "snapchat",
                "google",
                "direct",
                "other"
              ]
            }
          }
        ]
      },
      {
        "id": "delivered",
        "group": "history",
        "available": false,
        "needs": "a per-phone count of Delivered and Returned orders at the spam gate (issue 504)",
        "canHold": true,
        "ops": [
          {
            "op": "gte",
            "value": {
              "type": "int",
              "min": 1,
              "max": 1000
            }
          },
          {
            "op": "lte",
            "value": {
              "type": "int",
              "min": 0,
              "max": 1000
            }
          }
        ]
      },
      {
        "id": "returned",
        "group": "history",
        "available": false,
        "needs": "a per-phone count of Delivered and Returned orders at the spam gate (issue 504)",
        "canHold": true,
        "ops": [
          {
            "op": "gte",
            "value": {
              "type": "int",
              "min": 1,
              "max": 1000
            }
          },
          {
            "op": "lte",
            "value": {
              "type": "int",
              "min": 0,
              "max": 1000
            }
          }
        ]
      },
      {
        "id": "device_orders",
        "group": "identity",
        "available": true,
        "canHold": true,
        "ops": [
          {
            "op": "gte",
            "value": {
              "type": "windowed_count",
              "windows": [
                "1h",
                "6h",
                "24h",
                "7d"
              ],
              "min": 2,
              "max": 50
            }
          }
        ]
      },
      {
        "id": "device_phones",
        "group": "identity",
        "available": true,
        "canHold": true,
        "ops": [
          {
            "op": "gte",
            "value": {
              "type": "windowed_count",
              "windows": [
                "1h",
                "6h",
                "24h",
                "7d"
              ],
              "min": 2,
              "max": 20
            }
          }
        ]
      },
      {
        "id": "device_ad_clicks",
        "group": "identity",
        "available": false,
        "needs": "ad-click events from the storefront",
        "canHold": true,
        "ops": [
          {
            "op": "gte",
            "value": {
              "type": "windowed_count",
              "windows": [
                "6h",
                "24h",
                "7d"
              ],
              "min": 2,
              "max": 50
            }
          }
        ]
      },
      {
        "id": "shared_link",
        "group": "identity",
        "available": false,
        "needs": "shared-link signal from the storefront",
        "canHold": true,
        "ops": [
          {
            "op": "gte",
            "value": {
              "type": "windowed_count",
              "windows": [
                "1h",
                "24h"
              ],
              "min": 2,
              "max": 50
            }
          }
        ]
      },
      {
        "id": "ip_orders",
        "group": "identity",
        "available": false,
        "needs": "hashed buyer IP counter",
        "canHold": false,
        "ops": [
          {
            "op": "gte",
            "value": {
              "type": "windowed_count",
              "windows": [
                "10m",
                "1h",
                "6h"
              ],
              "min": 2,
              "max": 50
            }
          }
        ]
      },
      {
        "id": "fill_time",
        "group": "identity",
        "available": true,
        "canHold": true,
        "ops": [
          {
            "op": "lte",
            "value": {
              "type": "int",
              "min": 1,
              "max": 120
            }
          }
        ]
      },
      {
        "id": "network",
        "group": "identity",
        "available": false,
        "needs": "buyer country from the storefront relay",
        "canHold": true,
        "ops": [
          {
            "op": "abroad",
            "value": {
              "type": "none"
            }
          }
        ]
      },
      {
        "id": "app",
        "group": "identity",
        "available": true,
        "canHold": true,
        "ops": [
          {
            "op": "in_list",
            "value": {
              "type": "enum_list",
              "options": [
                "facebook",
                "instagram",
                "messenger",
                "tiktok",
                "snapchat",
                "telegram",
                "other_app",
                "browser"
              ]
            }
          }
        ]
      }
    ]
  },
  "limits": {
    "maxRules": 25,
    "maxConditions": 10,
    "maxListValues": 500,
    "maxListChars": 20000,
    "maxListCharsBusiness": 60000,
    "maxValueChars": 100,
    "nameMax": 60,
    "minContains": 3,
    "minWord": 2,
    "minPhonePrefix": 4,
    "windowsMs": {
      "10m": 600000,
      "1h": 3600000,
      "6h": 21600000,
      "24h": 86400000,
      "7d": 604800000
    },
    "quality": {
      "thinOrders": 30,
      "minDecided": 5,
      "minMatchedForShare": 3,
      "deliveredShare": 0.2,
      "broadShare": 0.3,
      "sampleMax": 500,
      "sampleDays": 90
    }
  },
  "templates": [
    {
      "id": "junk-names",
      "rule": {
        "name": "Junk-looking names",
        "enabled": true,
        "action": "spam",
        "conditions": [
          {
            "field": "name",
            "op": "contains",
            "value": [
              "asdf",
              "qwerty",
              "azerty",
              "xxxx"
            ]
          }
        ]
      }
    },
    {
      "id": "bulk-one-wilaya",
      "rule": {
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
    },
    {
      "id": "many-from-device",
      "rule": {
        "name": "Many orders from one device",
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
          }
        ]
      }
    },
    {
      "id": "in-app-fast-fill",
      "rule": {
        "name": "In-app browser and a very fast form",
        "enabled": true,
        "action": "flag",
        "conditions": [
          {
            "field": "app",
            "op": "in_list",
            "value": [
              "facebook",
              "instagram",
              "tiktok"
            ]
          },
          {
            "field": "fill_time",
            "op": "lte",
            "value": 5
          }
        ]
      }
    },
    {
      "id": "phone-prefixes",
      "rule": {
        "name": "Phone prefixes to watch",
        "enabled": true,
        "action": "flag",
        "conditions": [
          {
            "field": "phone",
            "op": "starts_with",
            "value": [
              "0000",
              "1111"
            ]
          }
        ]
      }
    },
    {
      "id": "fast-fill",
      "rule": {
        "name": "Form filled in seconds",
        "enabled": true,
        "action": "flag",
        "conditions": [
          {
            "field": "fill_time",
            "op": "lte",
            "value": 3
          }
        ]
      }
    }
  ]
}
```

### The store's rules before any is added: empty

```http
GET http://127.0.0.1:23100/spam/rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"

[]
```

### Create a rule: Flag as suspicious when the form was filled in 3 seconds or less (201, position 0)

```http
POST http://127.0.0.1:23100/spam/rules
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Form filled in seconds",
  "enabled": true,
  "action": "flag",
  "conditions": [
    {
      "field": "fill_time",
      "op": "lte",
      "value": 3
    }
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"a1-c+hvtuLPvJ+cN2ECjqBcnD2pWDo"

{
  "name": "Form filled in seconds",
  "enabled": true,
  "action": "flag",
  "conditions": [
    {
      "field": "fill_time",
      "op": "lte",
      "value": 3
    }
  ],
  "id": "<RULE_FLAG>",
  "position": 0
}
```

### Create a rule: To Spam when the wilaya is 16 AND the quantity is 5 or more (two conditions, position 1)

```http
POST http://127.0.0.1:23100/spam/rules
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

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"d3-/78xLEsFm5vS3mkQdDnsn0iuV60"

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
  ],
  "id": "<RULE_SPAM>",
  "position": 1
}
```

### Create a rule: Always accept orders from one number (position 2)

```http
POST http://127.0.0.1:23100/spam/rules
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Our own number",
  "enabled": true,
  "action": "accept",
  "conditions": [
    {
      "field": "phone",
      "op": "in_list",
      "value": [
        "0555123456"
      ]
    }
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"a8-4/j03Pz6cnWEzx9c3eILNPZQ3c0"

{
  "name": "Our own number",
  "enabled": true,
  "action": "accept",
  "conditions": [
    {
      "field": "phone",
      "op": "in_list",
      "value": [
        "0555123456"
      ]
    }
  ],
  "id": "<RULE_ACCEPT>",
  "position": 2
}
```

### An eleventh condition is refused: 400, spam.rule.too-many-conditions (max 10), nothing saved

```http
POST http://127.0.0.1:23100/spam/rules
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Too many conditions",
  "enabled": true,
  "action": "flag",
  "conditions": [
    {
      "field": "fill_time",
      "op": "lte",
      "value": 5
    },
    {
      "field": "fill_time",
      "op": "lte",
      "value": 5
    },
    {
      "field": "fill_time",
      "op": "lte",
      "value": 5
    },
    {
      "field": "fill_time",
      "op": "lte",
      "value": 5
    },
    {
      "field": "fill_time",
      "op": "lte",
      "value": 5
    },
    {
      "field": "fill_time",
      "op": "lte",
      "value": 5
    },
    {
      "field": "fill_time",
      "op": "lte",
      "value": 5
    },
    {
      "field": "fill_time",
      "op": "lte",
      "value": 5
    },
    {
      "field": "fill_time",
      "op": "lte",
      "value": 5
    },
    {
      "field": "fill_time",
      "op": "lte",
      "value": 5
    },
    {
      "field": "fill_time",
      "op": "lte",
      "value": 5
    }
  ]
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"91-nd1CbE7xvEJdEox/udJ0mDgsMAE"

{
  "code": "spam.invalid-input",
  "fields": [
    "conditions"
  ],
  "issues": [
    {
      "path": "conditions",
      "code": "spam.rule.too-many-conditions",
      "params": {
        "max": 10
      }
    }
  ]
}
```

### A phone prefix of 3 digits is refused: 400, spam.rule.value-too-short (min 4) on conditions.0.value

```http
POST http://127.0.0.1:23100/spam/rules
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

### Update: switch the Always accept rule off (it keeps its place)

```http
PUT http://127.0.0.1:23100/spam/rules/<RULE_ACCEPT>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Our own number",
  "enabled": false,
  "action": "accept",
  "conditions": [
    {
      "field": "phone",
      "op": "in_list",
      "value": [
        "0555123456"
      ]
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"a9-bomaOedSeTR4PUP5wsUhUebTVxI"

{
  "name": "Our own number",
  "enabled": false,
  "action": "accept",
  "conditions": [
    {
      "field": "phone",
      "op": "in_list",
      "value": [
        "0555123456"
      ]
    }
  ],
  "id": "<RULE_ACCEPT>",
  "position": 2
}
```

### Reorder: To Spam first, then Flag, then Always accept

```http
PUT http://127.0.0.1:23100/spam/rules/order
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "<RULE_SPAM>",
    "<RULE_FLAG>",
    "<RULE_ACCEPT>"
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"221-423Fy5jSNJediOiEth46pL28gMs"

[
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
    ],
    "id": "<RULE_SPAM>",
    "position": 0
  },
  {
    "name": "Form filled in seconds",
    "enabled": true,
    "action": "flag",
    "conditions": [
      {
        "field": "fill_time",
        "op": "lte",
        "value": 3
      }
    ],
    "id": "<RULE_FLAG>",
    "position": 1
  },
  {
    "name": "Our own number",
    "enabled": false,
    "action": "accept",
    "conditions": [
      {
        "field": "phone",
        "op": "in_list",
        "value": [
          "0555123456"
        ]
      }
    ],
    "id": "<RULE_ACCEPT>",
    "position": 2
  }
]
```

### The store's rules in evaluation order

```http
GET http://127.0.0.1:23100/spam/rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"221-423Fy5jSNJediOiEth46pL28gMs"

[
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
    ],
    "id": "<RULE_SPAM>",
    "position": 0
  },
  {
    "name": "Form filled in seconds",
    "enabled": true,
    "action": "flag",
    "conditions": [
      {
        "field": "fill_time",
        "op": "lte",
        "value": 3
      }
    ],
    "id": "<RULE_FLAG>",
    "position": 1
  },
  {
    "name": "Our own number",
    "enabled": false,
    "action": "accept",
    "conditions": [
      {
        "field": "phone",
        "op": "in_list",
        "value": [
          "0555123456"
        ]
      }
    ],
    "id": "<RULE_ACCEPT>",
    "position": 2
  }
]
```

### The other business's owner: none of the first business's rules

```http
GET http://127.0.0.1:23100/spam/rules
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"

[]
```

### The other business's owner updating a rule of the first business: 404, the rule is unchanged

```http
PUT http://127.0.0.1:23100/spam/rules/<RULE_SPAM>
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

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"1e-W80FCW2+YJ+g2Ogpxc1D9MoHTpQ"

{
  "code": "spam.rule-not-found"
}
```

### The other business's owner deleting it: 404

```http
DELETE http://127.0.0.1:23100/spam/rules/<RULE_SPAM>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"1e-W80FCW2+YJ+g2Ogpxc1D9MoHTpQ"

{
  "code": "spam.rule-not-found"
}
```

