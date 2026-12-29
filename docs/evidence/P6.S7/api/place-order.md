# POST /api/store/orders with a pack

The buyer orders a pack; the order records which products are in it, each with its share of the price.

### Placed: 201

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 203.0.113.81

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000201",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Amina Buyer",
    "phone": "0555060100",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "9",
      "quantity": 1,
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "16",
          "quantity": 1
        },
        {
          "variantId": "17",
          "quantity": 1
        }
      ]
    }
  ]
}

HTTP/1.1 201 Created
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Tue, 29 Dec 2026 02:11:07 GMT

{
  "id": "<ORDER_FIRST>",
  "status": "pending",
  "total": 7400,
  "shippingPrice": 500,
  "subtotal": 6900,
  "discountTotal": 0,
  "discounts": [],
  "orderClient": {
    "name": "Amina Buyer",
    "phone": "+213555060100",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "9",
      "quantity": 1,
      "unitPrice": 6900,
      "totalPrice": 6900
    }
  ],
  "track": "#00000001"
}
```

### Staff read the order: three products, whose shares add up to the price of the pack

```http
GET http://127.0.0.1:23100/orders/<ORDER_FIRST>/detail
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7e9-E6pgrXS3hwcVUvgOCEbZrGc6ryM"
date: Tue, 29 Dec 2026 02:11:07 GMT

{
  "id": "<ORDER_FIRST>",
  "storeId": "<STORE_DEMO>",
  "orderNumber": "#00000001",
  "createdAt": "2026-12-29T02:11:07.095Z",
  "status": "pending",
  "customStatus": null,
  "isSpam": false,
  "scheduledAt": null,
  "confirmedAt": null,
  "cancelReasonId": null,
  "pills": {
    "delivery": "not_shipped",
    "payment": "pending"
  },
  "items": [
    {
      "variantId": "9",
      "productId": "6",
      "name": "حزمة الصيف التجريبية",
      "sku": "DEMO-PACK",
      "quantity": 1,
      "unitPrice": 6900,
      "lineTotal": 6900,
      "originalUnitPrice": 6900,
      "kind": "cart",
      "contents": [
        {
          "variantId": "10",
          "quantity": 1
        },
        {
          "variantId": "16",
          "quantity": 1
        },
        {
          "variantId": "17",
          "quantity": 1
        }
      ],
      "components": [
        {
          "variantId": "10",
          "productId": "7",
          "shareTotal": 4176,
          "quantity": 1,
          "name": "فستان صيفي تجريبي - أسود",
          "sku": "DEMO-DRESS-1"
        },
        {
          "variantId": "16",
          "productId": "10",
          "shareTotal": 1362,
          "quantity": 1,
          "name": "وسادة مطرزة تجريبية - أحمر",
          "sku": "DEMO-CUSHION-1"
        },
        {
          "variantId": "17",
          "productId": "10",
          "shareTotal": 1362,
          "quantity": 1,
          "name": "وسادة مطرزة تجريبية - بيج",
          "sku": "DEMO-CUSHION-2"
        }
      ],
      "isPack": true
    }
  ],
  "totals": {
    "subtotal": 6900,
    "shipping": 500,
    "shippingPriceSource": "quote",
    "discountTotal": 0,
    "total": 7400,
    "itemCount": 1
  },
  "discounts": [],
  "buyer": {
    "name": "Amina Buyer",
    "phone": "+213555060100",
    "wilayaCode": "16",
    "communeOns": "1601",
    "communeName": {
      "name": "Alger Centre",
      "arabicName": "الجزائر الوسطى"
    },
    "address": "Rue de test 1",
    "deliveryType": "home",
    "note": null
  },
  "standing": {
    "isBanned": false,
    "banReason": null,
    "customerId": "263488977699344384"
  },
  "capabilities": {
    "ban": true
  },
  "assigneeId": null,
  "carrierAccountId": null,
  "assignment": {
    "how": null,
    "reason": null,
    "ruleId": null,
    "hops": 0,
    "flagged": false,
    "assignedAt": null,
    "history": []
  },
  "source": {
    "channel": "storefront",
    "source": "storefront",
    "attribution": null
  },
  "customFields": {
    "values": {},
    "missingFields": []
  },
  "people": [],
  "allowedActions": [
    "confirm",
    "cancel",
    "schedule",
    "set_custom_status",
    "mark_spam",
    "trust_device",
    "duplicate",
    "edit",
    "edit_items",
    "discount",
    "assign"
  ],
  "editable": true,
  "editReach": "all",
  "paymentEditable": true
}
```

