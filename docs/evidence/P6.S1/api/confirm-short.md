# POST /orders/confirm/:id, short on stock

The look-ahead and the confirm both warn, and the confirm goes through.

### The look-ahead names the product

```http
GET http://127.0.0.1:23100/orders/<ORDER_FIRST>/pre-confirm
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5a-Ocgbik/kRVjiNdt9IamxgigT+sk"
date: Tue, 29 Dec 2026 12:32:31 GMT

{
  "warnings": [
    {
      "checkId": "stock",
      "message": "stock.short",
      "lines": [
        "Synthetic wool coat"
      ]
    }
  ]
}
```

### The first order is confirmed, with the warning

```http
POST http://127.0.0.1:23100/orders/confirm/<ORDER_FIRST>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"160-gIzloxFQ/UvygxMgFfDXTQDrPvw"
date: Tue, 29 Dec 2026 12:32:31 GMT

{
  "id": "<ORDER_FIRST>",
  "orderNumber": "#00000016",
  "storeId": "<STORE_DEMO>",
  "status": "confirmed",
  "customStatus": null,
  "statusSince": "2026-12-29T12:32:31.374Z",
  "scheduledAt": null,
  "confirmedAt": "2026-12-29T12:32:31.374Z",
  "cancelReasonId": null,
  "isSpam": false,
  "warnings": [
    {
      "checkId": "stock",
      "message": "stock.short",
      "lines": [
        "Synthetic wool coat"
      ]
    }
  ]
}
```

### The second is confirmed with the bulk action, which says it is short too

```http
POST http://127.0.0.1:23100/orders/bulk
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "<ORDER_SECOND>"
  ],
  "status": "confirmed"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"80-4y45kn4g8asn87aYuIH60g1aL1U"
date: Tue, 29 Dec 2026 12:32:31 GMT

[
  {
    "id": "<ORDER_SECOND>",
    "ok": true,
    "warnings": [
      {
        "checkId": "stock",
        "message": "stock.short",
        "lines": [
          "Synthetic wool coat"
        ]
      }
    ]
  }
]
```

