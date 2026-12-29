# GET /orders?stock=short

The open orders that are short on stock. Needs `orders.stock-warnings.view`, in the list and in the export.

### Both orders are listed

```http
GET http://127.0.0.1:23100/orders?tab=all&stock=short&limit=100
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6eb-5isx6ECHoOyUh6EpiZE6q/YT5/s"
date: Tue, 29 Dec 2026 01:06:22 GMT

{
  "items": [
    {
      "id": "<ORDER_SECOND>",
      "orderId": "17",
      "orderNumber": "#00000017",
      "storeId": "<STORE_DEMO>",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "isLost": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555040002",
      "customerName": "Synthetic Second",
      "itemCount": 5,
      "total": 13000,
      "collect": 13000,
      "exchangeState": null,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "dashboard",
      "channel": "dashboard",
      "signals": [],
      "createdAt": "2026-12-29T01:06:19.983Z",
      "statusSince": "2026-12-29T01:06:19.983Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "1 Rue Didouche",
      "standing": {
        "isBanned": false,
        "banReason": null
      }
    },
    {
      "id": "<ORDER_FIRST>",
      "orderId": "16",
      "orderNumber": "#00000016",
      "storeId": "<STORE_DEMO>",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "isLost": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555040001",
      "customerName": "Synthetic First",
      "itemCount": 5,
      "total": 13000,
      "collect": 13000,
      "exchangeState": null,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "dashboard",
      "channel": "dashboard",
      "signals": [],
      "createdAt": "2026-12-29T01:06:19.497Z",
      "statusSince": "2026-12-29T01:06:19.497Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "1 Rue Didouche",
      "standing": {
        "isBanned": false,
        "banReason": null
      }
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTI5VDAxOjA2OjE5Ljk4MzAwMFoiLCIyNjM0NzI2NzI1MTAzMTY1NDQiXQ",
    "endCursor": "WyIyMDI2LTEyLTI5VDAxOjA2OjE5LjQ5NzAwMFoiLCIyNjM0NzI2NzA1MTgwMjIxNDQiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### A member without the key: 403

```http
GET http://127.0.0.1:23100/orders?tab=all&stock=short&limit=100
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"ab-jtN5glecipzPqu6edUbaGrMpNTo"
date: Tue, 29 Dec 2026 01:06:23 GMT

{
  "statusCode": 403,
  "code": "order-ops.list-stock-refused",
  "message": "You cannot see which orders are short on stock. Remove that filter to see the orders.",
  "path": "/orders"
}
```

### Their export with the same filter: 403

```http
POST http://127.0.0.1:23100/orders/export
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "storeId": "<STORE_DEMO>",
  "scope": "all",
  "template": "delivery-sheet",
  "format": "csv",
  "query": {
    "tab": "all",
    "stock": "short"
  }
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"b2-PQYuQpURW4OtH7wxjQdZb3aU1No"
date: Tue, 29 Dec 2026 01:06:23 GMT

{
  "statusCode": 403,
  "code": "order-ops.list-stock-refused",
  "message": "You cannot see which orders are short on stock. Remove that filter to see the orders.",
  "path": "/orders/export"
}
```

### Another business sees none of them

```http
GET http://127.0.0.1:23100/orders?tab=all&stock=short&limit=100
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7b-qP17CLhSFlag2L0BdeHEm4jiLNM"
date: Tue, 29 Dec 2026 01:06:23 GMT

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

