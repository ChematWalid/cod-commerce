# Custom order fields: definitions and an order's values

A business defines up to 30 fields (text, number or choice, Arabic and English labels, required or not); definitions are written with `store.settings.edit` and read with `orders.view`. An order's values are written with `orders.edit` (`PUT` replaces them, a key left out is cleared) and read with the `missingFields` of the required active fields without a value (D4307).

### Define two fields, one required: 200, both rows

```http
PUT http://127.0.0.1:23100/orders/custom-field-definitions
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "fields": [
    {
      "key": "gift_note",
      "label": {
        "ar": "ملاحظة الهدية",
        "en": "Gift note"
      },
      "kind": "text",
      "required": false,
      "active": true,
      "sortOrder": 0
    },
    {
      "key": "preferred_slot",
      "label": {
        "ar": "وقت التسليم المفضل",
        "en": "Preferred slot"
      },
      "kind": "choice",
      "options": [
        "Morning",
        "Evening"
      ],
      "required": true,
      "active": true,
      "sortOrder": 1
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"18e-1JLRSdZL83j9gbEHvQc9BBzd1H0"
date: Sat, 19 Dec 2026 22:22:22 GMT

[
  {
    "id": "260169917427355648",
    "key": "gift_note",
    "label": {
      "ar": "ملاحظة الهدية",
      "en": "Gift note"
    },
    "kind": "text",
    "options": null,
    "required": false,
    "active": true,
    "sortOrder": 0
  },
  {
    "id": "260169917431549952",
    "key": "preferred_slot",
    "label": {
      "ar": "وقت التسليم المفضل",
      "en": "Preferred slot"
    },
    "kind": "choice",
    "options": [
      "Morning",
      "Evening"
    ],
    "required": true,
    "active": true,
    "sortOrder": 1
  }
]
```

### A choice field with no options: 400 invalid-input

```http
PUT http://127.0.0.1:23100/orders/custom-field-definitions
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "fields": [
    {
      "key": "bad",
      "label": {
        "ar": "س",
        "en": "Bad"
      },
      "kind": "choice",
      "required": false,
      "active": true
    }
  ]
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"8c-FzBwTgfMM3PXZ1Wje01txlm3KaU"
date: Sat, 19 Dec 2026 22:22:22 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/custom-field-definitions"
}
```

### The definitions

```http
GET http://127.0.0.1:23100/orders/custom-field-definitions
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"18e-1JLRSdZL83j9gbEHvQc9BBzd1H0"
date: Sat, 19 Dec 2026 22:22:22 GMT

[
  {
    "id": "260169917427355648",
    "key": "gift_note",
    "label": {
      "ar": "ملاحظة الهدية",
      "en": "Gift note"
    },
    "kind": "text",
    "options": null,
    "required": false,
    "active": true,
    "sortOrder": 0
  },
  {
    "id": "260169917431549952",
    "key": "preferred_slot",
    "label": {
      "ar": "وقت التسليم المفضل",
      "en": "Preferred slot"
    },
    "kind": "choice",
    "options": [
      "Morning",
      "Evening"
    ],
    "required": true,
    "active": true,
    "sortOrder": 1
  }
]
```

### The order has no values yet: the required field is missing

```http
GET http://127.0.0.1:23100/orders/260169900335566848/custom-fields
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"30-9Yx7nb6+EuvfvlRHZGDhnZS0oRw"
date: Sat, 19 Dec 2026 22:22:22 GMT

{
  "values": {},
  "missingFields": [
    "preferred_slot"
  ]
}
```

### A value outside the choices: 400 invalid-input

```http
PUT http://127.0.0.1:23100/orders/260169900335566848/custom-fields
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "values": {
    "preferred_slot": "Night"
  }
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"94-gHLM0YM5rpP4NqDjbPFDXGrhTjQ"
date: Sat, 19 Dec 2026 22:22:22 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/260169900335566848/custom-fields"
}
```

### Both values: 200, nothing missing

```http
PUT http://127.0.0.1:23100/orders/260169900335566848/custom-fields
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "values": {
    "gift_note": "Wrap it, please",
    "preferred_slot": "Evening"
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"58-aSbNqzexteOX3HfE+0MjVGI1J5E"
date: Sat, 19 Dec 2026 22:22:22 GMT

{
  "values": {
    "gift_note": "Wrap it, please",
    "preferred_slot": "Evening"
  },
  "missingFields": []
}
```

