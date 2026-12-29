# The stock of a pack's products, from the order to the return

One pack is sold: a black dress, a red and a beige cushion. The pack itself is never counted.

### Before the order (black dress, red cushion, beige cushion, as shelf/held/at the courier: 20/0/0 20/0/0 20/0/0)

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"427-ikQBb59aylt+XBtR4Mykb3P0KKM"
date: Tue, 29 Dec 2026 02:11:06 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "10",
      "title": "وسادة مطرزة تجريبية",
      "variants": [
        {
          "id": "263488955029127168",
          "variantId": "16",
          "onHand": 20,
          "allocated": 0,
          "sellable": 20,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - أحمر",
          "sku": "DEMO-CUSHION-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        },
        {
          "id": "263488955121401856",
          "variantId": "17",
          "onHand": 20,
          "allocated": 0,
          "sellable": 20,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - بيج",
          "sku": "DEMO-CUSHION-2",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "7",
      "title": "فستان صيفي تجريبي",
      "variants": [
        {
          "id": "263488954928463872",
          "variantId": "10",
          "onHand": 20,
          "allocated": 0,
          "sellable": 20,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "فستان صيفي تجريبي - أسود",
          "sku": "DEMO-DRESS-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "10",
    "endCursor": "7",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Placed: one of each is held (black dress, red cushion, beige cushion, as shelf/held/at the courier: 20/1/0 20/1/0 20/1/0)

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"427-EcFVlYEui+o6jWVibWI7WLSjIr0"
date: Tue, 29 Dec 2026 02:11:08 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "10",
      "title": "وسادة مطرزة تجريبية",
      "variants": [
        {
          "id": "263488955029127168",
          "variantId": "16",
          "onHand": 20,
          "allocated": 1,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - أحمر",
          "sku": "DEMO-CUSHION-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        },
        {
          "id": "263488955121401856",
          "variantId": "17",
          "onHand": 20,
          "allocated": 1,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - بيج",
          "sku": "DEMO-CUSHION-2",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "7",
      "title": "فستان صيفي تجريبي",
      "variants": [
        {
          "id": "263488954928463872",
          "variantId": "10",
          "onHand": 20,
          "allocated": 1,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "فستان صيفي تجريبي - أسود",
          "sku": "DEMO-DRESS-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "10",
    "endCursor": "7",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Confirmed

```http
POST http://127.0.0.1:23100/orders/confirm/<ORDER_FIRST>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"115-vFud1rlQvzFhbNm4vuKbYPadhBQ"
date: Tue, 29 Dec 2026 02:11:08 GMT

{
  "id": "<ORDER_FIRST>",
  "orderNumber": "#00000001",
  "storeId": "<STORE_DEMO>",
  "status": "confirmed",
  "customStatus": null,
  "statusSince": "2026-12-29T02:11:08.151Z",
  "scheduledAt": null,
  "confirmedAt": "2026-12-29T02:11:08.151Z",
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": []
}
```

### After confirming: still held, not twice (black dress, red cushion, beige cushion, as shelf/held/at the courier: 20/1/0 20/1/0 20/1/0)

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"427-EcFVlYEui+o6jWVibWI7WLSjIr0"
date: Tue, 29 Dec 2026 02:11:08 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "10",
      "title": "وسادة مطرزة تجريبية",
      "variants": [
        {
          "id": "263488955029127168",
          "variantId": "16",
          "onHand": 20,
          "allocated": 1,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - أحمر",
          "sku": "DEMO-CUSHION-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        },
        {
          "id": "263488955121401856",
          "variantId": "17",
          "onHand": 20,
          "allocated": 1,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - بيج",
          "sku": "DEMO-CUSHION-2",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "7",
      "title": "فستان صيفي تجريبي",
      "variants": [
        {
          "id": "263488954928463872",
          "variantId": "10",
          "onHand": 20,
          "allocated": 1,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "فستان صيفي تجريبي - أسود",
          "sku": "DEMO-DRESS-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "10",
    "endCursor": "7",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Dispatched: off the shelf, with the courier (black dress, red cushion, beige cushion, as shelf/held/at the courier: 19/0/1 19/0/1 19/0/1)

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"427-RQqa2eqKKSflC8mpfByLHaivIZ0"
date: Tue, 29 Dec 2026 02:11:11 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "10",
      "title": "وسادة مطرزة تجريبية",
      "variants": [
        {
          "id": "263488955029127168",
          "variantId": "16",
          "onHand": 19,
          "allocated": 0,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - أحمر",
          "sku": "DEMO-CUSHION-1",
          "atCarrier": 1,
          "isLow": false,
          "isOut": false
        },
        {
          "id": "263488955121401856",
          "variantId": "17",
          "onHand": 19,
          "allocated": 0,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - بيج",
          "sku": "DEMO-CUSHION-2",
          "atCarrier": 1,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "7",
      "title": "فستان صيفي تجريبي",
      "variants": [
        {
          "id": "263488954928463872",
          "variantId": "10",
          "onHand": 19,
          "allocated": 0,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "فستان صيفي تجريبي - أسود",
          "sku": "DEMO-DRESS-1",
          "atCarrier": 1,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "10",
    "endCursor": "7",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Delivered (black dress, red cushion, beige cushion, as shelf/held/at the courier: 19/0/0 19/0/0 19/0/0)

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"427-Jzu/TfSmSIFz08lM3uMXBRVZj78"
date: Tue, 29 Dec 2026 02:11:11 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "10",
      "title": "وسادة مطرزة تجريبية",
      "variants": [
        {
          "id": "263488955029127168",
          "variantId": "16",
          "onHand": 19,
          "allocated": 0,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - أحمر",
          "sku": "DEMO-CUSHION-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        },
        {
          "id": "263488955121401856",
          "variantId": "17",
          "onHand": 19,
          "allocated": 0,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - بيج",
          "sku": "DEMO-CUSHION-2",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "7",
      "title": "فستان صيفي تجريبي",
      "variants": [
        {
          "id": "263488954928463872",
          "variantId": "10",
          "onHand": 19,
          "allocated": 0,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "فستان صيفي تجريبي - أسود",
          "sku": "DEMO-DRESS-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "10",
    "endCursor": "7",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### The red cushion came back, and nothing else (black dress, red cushion, beige cushion, as shelf/held/at the courier: 19/0/0 20/0/0 19/0/0)

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"427-5daV7Q0RRSo9nZnWi6rMRwfw564"
date: Tue, 29 Dec 2026 02:11:12 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "10",
      "title": "وسادة مطرزة تجريبية",
      "variants": [
        {
          "id": "263488955029127168",
          "variantId": "16",
          "onHand": 20,
          "allocated": 0,
          "sellable": 20,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - أحمر",
          "sku": "DEMO-CUSHION-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        },
        {
          "id": "263488955121401856",
          "variantId": "17",
          "onHand": 19,
          "allocated": 0,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - بيج",
          "sku": "DEMO-CUSHION-2",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "7",
      "title": "فستان صيفي تجريبي",
      "variants": [
        {
          "id": "263488954928463872",
          "variantId": "10",
          "onHand": 19,
          "allocated": 0,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "فستان صيفي تجريبي - أسود",
          "sku": "DEMO-DRESS-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "10",
    "endCursor": "7",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### A second order of the same pack is placed (black dress, red cushion, beige cushion, as shelf/held/at the courier: 19/1/0 20/1/0 19/1/0)

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"427-swKRCI/r+Yu5XUn7s2hVvCEDdc8"
date: Tue, 29 Dec 2026 02:11:13 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "10",
      "title": "وسادة مطرزة تجريبية",
      "variants": [
        {
          "id": "263488955029127168",
          "variantId": "16",
          "onHand": 20,
          "allocated": 1,
          "sellable": 19,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - أحمر",
          "sku": "DEMO-CUSHION-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        },
        {
          "id": "263488955121401856",
          "variantId": "17",
          "onHand": 19,
          "allocated": 1,
          "sellable": 18,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - بيج",
          "sku": "DEMO-CUSHION-2",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "7",
      "title": "فستان صيفي تجريبي",
      "variants": [
        {
          "id": "263488954928463872",
          "variantId": "10",
          "onHand": 19,
          "allocated": 1,
          "sellable": 18,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "فستان صيفي تجريبي - أسود",
          "sku": "DEMO-DRESS-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "10",
    "endCursor": "7",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### After the edit: the red cushion is free again, two beige ones are held (black dress, red cushion, beige cushion, as shelf/held/at the courier: 19/1/0 20/0/0 19/2/0)

```http
GET http://127.0.0.1:23100/inventory
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"427-VQnrR4lBvwL57HTLEZtaIQtoKag"
date: Tue, 29 Dec 2026 02:11:15 GMT

{
  "items": [
    {
      "storeId": "<STORE_DEMO>",
      "productId": "10",
      "title": "وسادة مطرزة تجريبية",
      "variants": [
        {
          "id": "263488955029127168",
          "variantId": "16",
          "onHand": 20,
          "allocated": 0,
          "sellable": 20,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - أحمر",
          "sku": "DEMO-CUSHION-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        },
        {
          "id": "263488955121401856",
          "variantId": "17",
          "onHand": 19,
          "allocated": 2,
          "sellable": 17,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "وسادة مطرزة تجريبية - بيج",
          "sku": "DEMO-CUSHION-2",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    },
    {
      "storeId": "<STORE_DEMO>",
      "productId": "7",
      "title": "فستان صيفي تجريبي",
      "variants": [
        {
          "id": "263488954928463872",
          "variantId": "10",
          "onHand": 19,
          "allocated": 1,
          "sellable": 18,
          "damaged": 0,
          "lowQuantity": null,
          "price": null,
          "name": "فستان صيفي تجريبي - أسود",
          "sku": "DEMO-DRESS-1",
          "atCarrier": 0,
          "isLow": false,
          "isOut": false
        }
      ]
    }
  ],
  "pageInfo": {
    "startCursor": "10",
    "endCursor": "7",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

