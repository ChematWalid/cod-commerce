# Manual discounts: POST and DELETE /orders/:id/discounts

A whole positive amount in DZD, a note and the total the agent saw (`expectedTotal`, in the body for `POST`, in the query for `DELETE`), before dispatch (D4303): a stale total is 409 and nothing is written, so a retry never takes the amount off twice. The answer is the row and the order's totals; a discount that would pass the goods is 422. `orders.discount`.

### Add 300 DZD at the total the agent saw: 201, the row and the totals

```http
POST http://127.0.0.1:23100/orders/260169900335566848/discounts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 300,
  "note": "Goodwill after a late call",
  "expectedTotal": 6260
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"d2-DKEfIXB3kM/IxXFC3NkpH2M4fOU"
date: Sat, 19 Dec 2026 22:22:20 GMT

{
  "discount": {
    "id": "260169908900335616",
    "amount": 300,
    "note": "Goodwill after a late call",
    "actorId": "2",
    "createdAt": "2026-12-19T22:22:20.005Z"
  },
  "totals": {
    "goods": 5760,
    "shipping": 500,
    "discounts": 300,
    "total": 5960
  }
}
```

### The same request again on the stale page: 409 order-total-changed, not taken off twice

```http
POST http://127.0.0.1:23100/orders/260169900335566848/discounts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 300,
  "note": "Goodwill after a late call",
  "expectedTotal": 6260
}

HTTP/1.1 409 Conflict
content-type: application/json; charset=utf-8
etag: W/"17e-b2UIC2LTMsk6Ei7JAyJFWyHKb20"
date: Sat, 19 Dec 2026 22:22:20 GMT

{
  "statusCode": 409,
  "code": "order-ops.order-total-changed",
  "message": "The total changed since you checked it. Review the new total and save again.",
  "preview": {
    "before": {
      "goods": 5760,
      "shipping": 500,
      "discounts": 300,
      "total": 5960
    },
    "after": {
      "goods": 5760,
      "shipping": 500,
      "discounts": 300,
      "total": 5960
    },
    "delta": 0,
    "drift": 0,
    "lines": [],
    "fields": []
  },
  "path": "/orders/260169900335566848/discounts"
}
```

### A discount above the goods: 422 manual-discount-exceeds-goods

```http
POST http://127.0.0.1:23100/orders/260169900335566848/discounts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 90000,
  "note": "All of it",
  "expectedTotal": 5960
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"ba-OdtWqwS8B3qonbI2FVxv1aqHdpU"
date: Sat, 19 Dec 2026 22:22:20 GMT

{
  "statusCode": 422,
  "code": "order-ops.manual-discount-exceeds-goods",
  "message": "The manual discounts would be more than the products' price.",
  "path": "/orders/260169900335566848/discounts"
}
```

### A body with no note: 400 invalid-input

```http
POST http://127.0.0.1:23100/orders/260169900335566848/discounts
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 100,
  "expectedTotal": 5960
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"90-oZ0EqDk9WZji+aOmWuAzayGQWdY"
date: Sat, 19 Dec 2026 22:22:20 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/260169900335566848/discounts"
}
```

### Remove it at the total the agent saw (?expectedTotal=): 200, the totals without it

```http
DELETE http://127.0.0.1:23100/orders/260169900335566848/discounts/260169908900335616?expectedTotal=5960
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"38-r2Y8WYMbcGweXE4RoJaILPHSdM4"
date: Sat, 19 Dec 2026 22:22:20 GMT

{
  "goods": 5760,
  "shipping": 500,
  "discounts": 0,
  "total": 6260
}
```

### Remove it again: 404 (the order holds no such discount)

```http
DELETE http://127.0.0.1:23100/orders/260169900335566848/discounts/260169908900335616?expectedTotal=6260
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"b0-enWk1whBvawOPbUaqNoQL4c8S/I"
date: Sat, 19 Dec 2026 22:22:21 GMT

{
  "statusCode": 404,
  "code": "order-ops.manual-discount-not-found",
  "message": "This discount is not on this order.",
  "path": "/orders/260169900335566848/discounts/260169908900335616"
}
```

