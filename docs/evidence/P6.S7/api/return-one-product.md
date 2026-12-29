# POST /orders/:id/returns, one product of a pack

The buyer keeps the dress and a cushion and sends the red cushion back. A product of a pack is named by its `componentId`.

### What can come back: each product of the pack

```http
GET http://127.0.0.1:23100/orders/<ORDER_FIRST>/returnable
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6a4-PDbkAvR9R7eJDu0B1UqqEexBDhE"
date: Tue, 29 Dec 2026 02:11:12 GMT

{
  "status": "ok",
  "takesAll": false,
  "items": [
    {
      "itemId": "263488975799320576",
      "componentId": "263488976252305408",
      "productId": "7",
      "variantId": "10",
      "label": "فستان صيفي تجريبي - أسود",
      "pack": {
        "variantId": "9",
        "label": "حزمة الصيف التجريبية",
        "packs": 1,
        "contents": [
          {
            "variantId": "10",
            "quantity": 1,
            "label": "فستان صيفي تجريبي - أسود"
          },
          {
            "variantId": "16",
            "quantity": 1,
            "label": "وسادة مطرزة تجريبية - أحمر"
          },
          {
            "variantId": "17",
            "quantity": 1,
            "label": "وسادة مطرزة تجريبية - بيج"
          }
        ]
      },
      "ordered": 1,
      "left": 1,
      "suggested": 0
    },
    {
      "itemId": "263488975799320576",
      "componentId": "263488976256499712",
      "productId": "10",
      "variantId": "16",
      "label": "وسادة مطرزة تجريبية - أحمر",
      "pack": {
        "variantId": "9",
        "label": "حزمة الصيف التجريبية",
        "packs": 1,
        "contents": [
          {
            "variantId": "10",
            "quantity": 1,
            "label": "فستان صيفي تجريبي - أسود"
          },
          {
            "variantId": "16",
            "quantity": 1,
            "label": "وسادة مطرزة تجريبية - أحمر"
          },
          {
            "variantId": "17",
            "quantity": 1,
            "label": "وسادة مطرزة تجريبية - بيج"
          }
        ]
      },
      "ordered": 1,
      "left": 1,
      "suggested": 0
    },
    {
      "itemId": "263488975799320576",
      "componentId": "263488976260694016",
      "productId": "10",
      "variantId": "17",
      "label": "وسادة مطرزة تجريبية - بيج",
      "pack": {
        "variantId": "9",
        "label": "حزمة الصيف التجريبية",
        "packs": 1,
        "contents": [
          {
            "variantId": "10",
            "quantity": 1,
            "label": "فستان صيفي تجريبي - أسود"
          },
          {
            "variantId": "16",
            "quantity": 1,
            "label": "وسادة مطرزة تجريبية - أحمر"
          },
          {
            "variantId": "17",
            "quantity": 1,
            "label": "وسادة مطرزة تجريبية - بيج"
          }
        ]
      },
      "ordered": 1,
      "left": 1,
      "suggested": 0
    }
  ]
}
```

### The pack named without its product: 422

```http
POST http://127.0.0.1:23100/orders/<ORDER_FIRST>/returns
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "items": [
    {
      "itemId": "263488975799320576",
      "quantity": 1
    }
  ]
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"8b-05jtul3iL44oI5g8dBQIhV9j7JE"
date: Tue, 29 Dec 2026 02:11:12 GMT

{
  "statusCode": 422,
  "code": "returns.pack-product-required",
  "message": "Choose which products of the pack come back, not the pack as a whole."
}
```

### The red cushion: a return opens

```http
POST http://127.0.0.1:23100/orders/<ORDER_FIRST>/returns
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "items": [
    {
      "itemId": "263488975799320576",
      "componentId": "263488976256499712",
      "quantity": 1
    }
  ]
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1b-ni9qrwgG77XkVl+ZiaHWmO4boCU"
date: Tue, 29 Dec 2026 02:11:12 GMT

{
  "id": "<RETURN>"
}
```

### The return names the product and its pack

```http
GET http://127.0.0.1:23100/orders/returns/<RETURN>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"25d-W4v8CG7aeLbBvyDGk04XYJgOXJ0"
date: Tue, 29 Dec 2026 02:11:12 GMT

{
  "id": "<RETURN>",
  "codOrderId": "<ORDER_FIRST>",
  "storeId": "<STORE_DEMO>",
  "kind": "after-delivery",
  "openedAt": "2026-12-29T02:11:12.310Z",
  "processedAt": null,
  "trackingNumber": "#00000001",
  "cancellable": true,
  "carrier": {
    "name": "Packs courier",
    "system": "private-courier"
  },
  "orderNumber": "#00000001",
  "customerName": "Amina Buyer",
  "phoneE164": "+213555060100",
  "wilayaCode": "16",
  "items": [
    {
      "productId": "10",
      "variantId": "16",
      "label": "وسادة مطرزة تجريبية - أحمر",
      "packs": [
        {
          "variantId": "9",
          "label": "حزمة الصيف التجريبية",
          "quantity": 1
        }
      ],
      "quantity": 1
    }
  ],
  "result": null
}
```

### It arrived whole: processed

```http
POST http://127.0.0.1:23100/orders/returns/process/<RETURN>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "products": [
    {
      "variantId": "16",
      "totalQuantity": 1,
      "damageQuantity": 0
    }
  ]
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"76-6mmdP/o6cGXeEkCw1G3RAqV14l0"
date: Tue, 29 Dec 2026 02:11:12 GMT

{
  "id": "<RETURN>",
  "lines": [
    {
      "productId": "10",
      "variantId": "16",
      "restockQty": 1,
      "damagedQty": 0,
      "missingQty": 0
    }
  ]
}
```

