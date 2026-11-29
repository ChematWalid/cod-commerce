# Admin API codOrders

The merchant's list of COD orders (D3419): the `cod_order` read model, newest first, a keyset cursor (`after` is the previous page's `nextCursor`), an optional status and store, and the signals each order was recorded with. A merchant reads their own business only; a store of another business is refused. Orders held at intake are not in it.

### All 8 orders of the Arabic store, newest first (the held submits are not orders; #00000008 carries TURNSTILE_MISSING, #00000007 passed its check)

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String, $status: String, $after: String, $first: Int) { codOrders(storeId: $storeId, status: $status, after: $after, first: $first) { items { orderNumber status storeId wilayaCode communeOns deliveryType phoneE164 customerName itemCount total discountTotal hasDiscount source channel signals isSpam } nextCursor } }",
  "variables": {
    "first": 100
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"b0a-QJzX7lwr/vuyUwRJDwO5zjmlSb4"
date: Sun, 29 Nov 2026 03:47:06 GMT

{
  "data": {
    "codOrders": {
      "items": [
        {
          "orderNumber": "#00000008",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        },
        {
          "orderNumber": "#00000007",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [],
          "isSpam": false
        },
        {
          "orderNumber": "#00000006",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        },
        {
          "orderNumber": "#00000005",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        },
        {
          "orderNumber": "#00000004",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        },
        {
          "orderNumber": "#00000003",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        },
        {
          "orderNumber": "#00000002",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        },
        {
          "orderNumber": "#00000001",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 2,
          "total": 6900,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        }
      ],
      "nextCursor": null
    }
  }
}
```

### First page of 3, with its `nextCursor`

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String, $status: String, $after: String, $first: Int) { codOrders(storeId: $storeId, status: $status, after: $after, first: $first) { items { orderNumber status storeId wilayaCode communeOns deliveryType phoneE164 customerName itemCount total discountTotal hasDiscount source channel signals isSpam } nextCursor } }",
  "variables": {
    "first": 3
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"47d-huATf7W8w+tjGOBZmOqdzrIg8aE"
date: Sun, 29 Nov 2026 03:47:06 GMT

{
  "data": {
    "codOrders": {
      "items": [
        {
          "orderNumber": "#00000008",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        },
        {
          "orderNumber": "#00000007",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [],
          "isSpam": false
        },
        {
          "orderNumber": "#00000006",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        }
      ],
      "nextCursor": "<COD_ORDERS_CURSOR>"
    }
  }
}
```

### The next 3 after that cursor

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String, $status: String, $after: String, $first: Int) { codOrders(storeId: $storeId, status: $status, after: $after, first: $first) { items { orderNumber status storeId wilayaCode communeOns deliveryType phoneE164 customerName itemCount total discountTotal hasDiscount source channel signals isSpam } nextCursor } }",
  "variables": {
    "first": 3,
    "after": "<COD_ORDERS_CURSOR>"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"490-qghG9CEzHHLWGj93+mV7QKZaF6s"
date: Sun, 29 Nov 2026 03:47:06 GMT

{
  "data": {
    "codOrders": {
      "items": [
        {
          "orderNumber": "#00000005",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        },
        {
          "orderNumber": "#00000004",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        },
        {
          "orderNumber": "#00000003",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "wilayaCode": "16",
          "communeOns": 1601,
          "deliveryType": "home",
          "phoneE164": "+213555123456",
          "customerName": "Test Buyer",
          "itemCount": 1,
          "total": 3700,
          "discountTotal": 0,
          "hasDiscount": false,
          "source": "storefront",
          "channel": "storefront",
          "signals": [
            "TURNSTILE_MISSING"
          ],
          "isSpam": false
        }
      ],
      "nextCursor": "WyIyMDI2LTExLTI5VDAzOjQ2OjU0LjA2MTAwMFoiLCIyNTI2NDE0NDU1NDkxODI5NzYiXQ"
    }
  }
}
```

### The status filter: no Cancelled order

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String, $status: String, $after: String, $first: Int) { codOrders(storeId: $storeId, status: $status, after: $after, first: $first) { items { orderNumber status storeId wilayaCode communeOns deliveryType phoneE164 customerName itemCount total discountTotal hasDiscount source channel signals isSpam } nextCursor } }",
  "variables": {
    "status": "Cancelled",
    "first": 3
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"36-dNB9Sw5F72N9JWCKlsLhOkZ5cG0"
date: Sun, 29 Nov 2026 03:47:07 GMT

{
  "data": {
    "codOrders": {
      "items": [],
      "nextCursor": null
    }
  }
}
```

### The other business's owner reading the same page on their own store: none of the Arabic store's orders

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_SECOND>

{
  "query": "query ($storeId: String, $status: String, $after: String, $first: Int) { codOrders(storeId: $storeId, status: $status, after: $after, first: $first) { items { orderNumber status storeId wilayaCode communeOns deliveryType phoneE164 customerName itemCount total discountTotal hasDiscount source channel signals isSpam } nextCursor } }",
  "variables": {
    "first": 100
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"36-dNB9Sw5F72N9JWCKlsLhOkZ5cG0"
date: Sun, 29 Nov 2026 03:47:07 GMT

{
  "data": {
    "codOrders": {
      "items": [],
      "nextCursor": null
    }
  }
}
```

### The Arabic store's owner naming the other business's store: refused

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String, $status: String, $after: String, $first: Int) { codOrders(storeId: $storeId, status: $status, after: $after, first: $first) { items { orderNumber status storeId wilayaCode communeOns deliveryType phoneE164 customerName itemCount total discountTotal hasDiscount source channel signals isSpam } nextCursor } }",
  "variables": {
    "storeId": "<STORE_SECOND>",
    "first": 100
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"bb-eu5mn4Veb+2pYBPNJ/dt4uhAtko"
date: Sun, 29 Nov 2026 03:47:07 GMT

{
  "errors": [
    {
      "message": "You are not currently authorized to perform this action",
      "locations": [
        {
          "line": 1,
          "column": 74
        }
      ],
      "path": [
        "codOrders"
      ],
      "extensions": {
        "code": "FORBIDDEN"
      }
    }
  ],
  "data": null
}
```

