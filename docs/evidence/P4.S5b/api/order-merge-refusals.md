# Who may not merge (ADR 0002)

The merge needs `orders.cancel` as well as `orders.edit`, because it cancels one order. A member with `orders.edit` but not `orders.cancel` anywhere is refused before any order is read (403); an order of another business is the same 404 an unknown id gets. Nothing is written in either case.

### A member with orders.edit and no orders.cancel merges the newer order: 403, nothing written

```http
POST http://127.0.0.1:23100/orders/260246984911228928/merge
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8a-D9E5TID550TzHhSSSM0mzG4ukq0"
date: Sun, 20 Dec 2026 03:28:38 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-20T03:28:38.730Z",
  "path": "/orders/260246984911228928/merge"
}
```

### The pair is untouched: both still pending

```http
GET http://127.0.0.1:23100/orders?tab=all&q=0555123405
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"641-LiV7OaxL/3P7WshCoZy/b8gHcmk"
date: Sun, 20 Dec 2026 03:28:38 GMT

{
  "items": [
    {
      "id": "260246984911228928",
      "orderId": "10",
      "orderNumber": "#00000010",
      "storeId": "<STORE_DEMO>",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": true,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555123405",
      "customerName": "Amina Buyer",
      "itemCount": 2,
      "total": 6900,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-20T03:28:36.039Z",
      "statusSince": "2026-12-20T03:28:36.039Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 1,
      "address": "Rue de test 1"
    },
    {
      "id": "260246976749113344",
      "orderId": "9",
      "orderNumber": "#00000009",
      "storeId": "<STORE_DEMO>",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": true,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555123405",
      "customerName": "Amina Buyer",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-20T03:28:34.048Z",
      "statusSince": "2026-12-20T03:28:34.048Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Rue de test 1"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTIwVDAzOjI4OjM2LjAzOTAwMFoiLCIyNjAyNDY5ODQ5MTEyMjg5MjgiXQ",
    "endCursor": "WyIyMDI2LTEyLTIwVDAzOjI4OjM0LjA0ODAwMFoiLCIyNjAyNDY5NzY3NDkxMTMzNDQiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### The other business's owner merges the newer order: 404 order-not-found

```http
POST http://127.0.0.1:23100/orders/260246984911228928/merge
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7c-BLidlIS0syLhYuDSR/IsZjU2pUg"
date: Sun, 20 Dec 2026 03:28:39 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/260246984911228928/merge"
}
```

### Their own list of orders: none of the first business's

```http
GET http://127.0.0.1:23100/orders?tab=all&q=0555123405
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7b-qP17CLhSFlag2L0BdeHEm4jiLNM"
date: Sun, 20 Dec 2026 03:28:39 GMT

{
  "items": [],
  "pageInfo": {
    "startCursor": null,
    "endCursor": null,
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

