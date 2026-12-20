# Who may not merge (ADR 0002)

The merge needs `orders.cancel` as well as `orders.edit`, because it cancels one order. A member with `orders.edit` but not `orders.cancel` anywhere is refused before any order is read (403); an order of another business is the same 404 an unknown id gets. Nothing is written in either case.

### A member with orders.edit and no orders.cancel merges the newer order: 403, nothing written

```http
POST http://127.0.0.1:23100/orders/260227743428382720/merge
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8a-lwgIgrwHesLzsXDAqz2oOsP8kmU"
date: Sun, 20 Dec 2026 02:12:11 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-20T02:12:11.746Z",
  "path": "/orders/260227743428382720/merge"
}
```

### The pair is untouched: both still pending

```http
GET http://127.0.0.1:23100/orders?tab=all&q=0555123405
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"641-rhS8w8A1RxJ+YtoHliehFncziIA"
date: Sun, 20 Dec 2026 02:12:11 GMT

{
  "items": [
    {
      "id": "260227743428382720",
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
      "createdAt": "2026-12-20T02:12:08.300Z",
      "statusSince": "2026-12-20T02:12:08.300Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 1,
      "address": "Rue de test 1"
    },
    {
      "id": "260227734033141760",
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
      "createdAt": "2026-12-20T02:12:06.145Z",
      "statusSince": "2026-12-20T02:12:06.145Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Rue de test 1"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTIwVDAyOjEyOjA4LjMwMDAwMFoiLCIyNjAyMjc3NDM0MjgzODI3MjAiXQ",
    "endCursor": "WyIyMDI2LTEyLTIwVDAyOjEyOjA2LjE0NTAwMFoiLCIyNjAyMjc3MzQwMzMxNDE3NjAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### The other business's owner merges the newer order: 404 order-not-found

```http
POST http://127.0.0.1:23100/orders/260227743428382720/merge
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"7c-bgZK/Imcr4U8sgnf/0PZheLHG5Q"
date: Sun, 20 Dec 2026 02:12:12 GMT

{
  "statusCode": 404,
  "code": "order-ops.order-not-found",
  "message": "Order not found.",
  "path": "/orders/260227743428382720/merge"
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
date: Sun, 20 Dec 2026 02:12:12 GMT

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

