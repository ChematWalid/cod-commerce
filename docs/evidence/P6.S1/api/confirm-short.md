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
date: Fri, 01 Jan 2027 13:01:40 GMT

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
etag: W/"160-C9z/YorfWzBkHEhSqG+FvDBuU2U"
date: Fri, 01 Jan 2027 13:01:40 GMT

{
  "id": "<ORDER_FIRST>",
  "orderNumber": "#00000016",
  "storeId": "<STORE_DEMO>",
  "status": "confirmed",
  "customStatus": null,
  "statusSince": "2027-01-01T13:01:40.483Z",
  "scheduledAt": null,
  "confirmedAt": "2027-01-01T13:01:40.483Z",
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
etag: W/"80-zl2yaNMfJpgbWhTYWFydzCeLz28"
date: Fri, 01 Jan 2027 13:01:40 GMT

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

