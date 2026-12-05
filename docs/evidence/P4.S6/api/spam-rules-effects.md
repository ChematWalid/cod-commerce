# What rules do to a storefront submit

The spam engine weighs a verified submit with the store's rules in list order, skipping the ones switched off (D4603): To Spam holds the order (201 with `track` null, a `RULE` reason carrying the rule id), Flag as suspicious lets it through and marks the placed order (`riskLevel` `suspicious`, `riskReasons` `RULE:<ruleId>`), Always accept skips the built-in reasons. A rule on the device's order count sees the submit being weighed, so a threshold of 3 holds the third.

### A temporary rule: To Spam when the device has 3 orders or more in 24 hours (position 3)

```http
POST http://127.0.0.1:23100/spam/rules
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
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

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"c3-OlvlodjU6ITOedC9A0ecXAErbfQ"

{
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
  ],
  "id": "<RULE_VELOCITY>",
  "position": 3
}
```

### The device's second order is placed: 201 with its number

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.11
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000090",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Rachid Amrani",
    "phone": "0555020001",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sat, 05 Dec 2026 06:03:57 GMT

{
  "id": "254850262018035712",
  "status": "pending",
  "total": 3700,
  "shippingPrice": 500,
  "subtotal": 3200,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Rachid Amrani",
    "phone": "+213555020001",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1,
      "unitPrice": 3200,
      "totalPrice": 3200
    }
  ],
  "track": "#00000010"
}
```

### The device's third order is held by the rule: 201, track null, no number

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.12
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000090",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Rachid Amrani",
    "phone": "0555020001",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sat, 05 Dec 2026 06:03:57 GMT

{
  "id": "254850263930638336",
  "status": "pending",
  "total": 3700,
  "shippingPrice": 500,
  "subtotal": 3200,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Rachid Amrani",
    "phone": "+213555020001",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1,
      "unitPrice": 3200,
      "totalPrice": 3200
    }
  ],
  "track": null
}
```

### The held list: one hold, reason RULE naming the rule

```http
GET http://127.0.0.1:23100/spam/held
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"25d-LiExTG0GgT3Pph58QKlhFpALoAQ"

{
  "items": [
    {
      "id": "254850263930638336",
      "storeId": "<STORE_DEMO>",
      "createdAt": "2026-12-05T06:03:57.773Z",
      "expiresAt": "2027-01-04T06:03:57.773Z",
      "customer": {
        "name": "Rachid Amrani",
        "phone": "+213555020001",
        "provinceCode": "16",
        "townOns": "1601"
      },
      "items": [
        {
          "variantId": "69",
          "quantity": 1
        }
      ],
      "total": 3700,
      "reasons": [
        {
          "code": "RULE",
          "params": {
            "ruleId": "<RULE_VELOCITY>",
            "ruleName": "Many orders from one device"
          }
        }
      ],
      "device": {
        "os": "Android",
        "key": "00000000-0000-4000-8000-000000000090",
        "inApp": "browser",
        "browser": "Chrome",
        "phones24h": 1,
        "deviceType": "mobile",
        "wilayas24h": 1,
        "submissions24h": 3
      }
    }
  ],
  "nextAfter": null
}
```

### Delete the temporary rule: 204, the other rules keep their order

```http
DELETE http://127.0.0.1:23100/spam/rules/<RULE_VELOCITY>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 204 No Content

```

### The store's rules after the delete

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

### Five pieces to wilaya 16 meets the first rule: held, 201, track null

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.13
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000091",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Hakim Larbi",
    "phone": "0777020002",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 5
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sat, 05 Dec 2026 06:03:58 GMT

{
  "id": "254850267307053056",
  "status": "pending",
  "total": 16500,
  "shippingPrice": 500,
  "subtotal": 16000,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Hakim Larbi",
    "phone": "+213777020002",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 5,
      "unitPrice": 3200,
      "totalPrice": 16000
    }
  ],
  "track": null
}
```

### A form filled in 2 seconds meets the Flag rule: the order is placed, 201 with its number

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.14
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000092",
  "pageMs": 42000,
  "formMs": 2000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Soraya Mebarki",
    "phone": "0666020003",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sat, 05 Dec 2026 06:03:59 GMT

{
  "id": "254850271589437440",
  "status": "pending",
  "total": 3700,
  "shippingPrice": 500,
  "subtotal": 3200,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Soraya Mebarki",
    "phone": "+213666020003",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1,
      "unitPrice": 3200,
      "totalPrice": 3200
    }
  ],
  "track": "#00000011"
}
```

### codOrders: the flagged order reads riskLevel suspicious and the rule that flagged it; every other order reads null and []

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($first: Int) { codOrders(first: $first) { items { orderNumber status customerName itemCount riskLevel riskReasons } } }",
  "variables": {
    "first": 20
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"5a7-S4KVh4bmwvaXdUck6EGzIprwSJo"
date: Sat, 05 Dec 2026 06:04:00 GMT

{
  "data": {
    "codOrders": {
      "items": [
        {
          "orderNumber": "#00000011",
          "status": "Pending",
          "customerName": "Soraya Mebarki",
          "itemCount": 1,
          "riskLevel": "suspicious",
          "riskReasons": [
            "RULE:<RULE_FLAG>"
          ]
        },
        {
          "orderNumber": "#00000010",
          "status": "Pending",
          "customerName": "Rachid Amrani",
          "itemCount": 1,
          "riskLevel": null,
          "riskReasons": []
        },
        {
          "orderNumber": "#00000009",
          "status": "Pending",
          "customerName": "Rachid Amrani",
          "itemCount": 1,
          "riskLevel": null,
          "riskReasons": []
        },
        {
          "orderNumber": "#00000008",
          "status": "Pending",
          "customerName": "Fares Bouzid",
          "itemCount": 1,
          "riskLevel": null,
          "riskReasons": []
        },
        {
          "orderNumber": "#00000007",
          "status": "Pending",
          "customerName": "Nadia Saidi",
          "itemCount": 7,
          "riskLevel": null,
          "riskReasons": []
        },
        {
          "orderNumber": "#00000006",
          "status": "Pending",
          "customerName": "Omar Brahimi",
          "itemCount": 6,
          "riskLevel": null,
          "riskReasons": []
        },
        {
          "orderNumber": "#00000005",
          "status": "Pending",
          "customerName": "Lila Cherif",
          "itemCount": 5,
          "riskLevel": null,
          "riskReasons": []
        },
        {
          "orderNumber": "#00000004",
          "status": "Pending",
          "customerName": "Karim Messaoudi",
          "itemCount": 1,
          "riskLevel": null,
          "riskReasons": []
        },
        {
          "orderNumber": "#00000003",
          "status": "Pending",
          "customerName": "Samia Kaci",
          "itemCount": 2,
          "riskLevel": null,
          "riskReasons": []
        },
        {
          "orderNumber": "#00000002",
          "status": "Pending",
          "customerName": "Yacine Haddad",
          "itemCount": 1,
          "riskLevel": null,
          "riskReasons": []
        },
        {
          "orderNumber": "#00000001",
          "status": "Pending",
          "customerName": "Amina Benali",
          "itemCount": 1,
          "riskLevel": null,
          "riskReasons": []
        }
      ]
    }
  }
}
```

