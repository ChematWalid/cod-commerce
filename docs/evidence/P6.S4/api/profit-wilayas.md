# GET /finance/products/:id/wilayas

What a product earned in each wilaya. Needs `finance.profit.view`; profit needs `inventory.buy-prices`.

### The scarf, the lowest delivery rate first

```http
GET http://127.0.0.1:23100/finance/products/52/wilayas?from=2026-12-31&to=2027-01-02&sort=lowest-rate
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"10e-Io89VmvZfIKy39XXCBF2ugCUUr0"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "productName": "Synthetic scarf",
  "rows": [
    {
      "wilayaCode": "16",
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 1500,
      "profitBeforeAds": 1975,
      "perDelivered": {
        "state": "incomplete"
      },
      "incomplete": true
    }
  ],
  "withoutOrder": {
    "profit": -300,
    "incomplete": false
  }
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/products/52/wilayas?from=2026-12-31&to=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"a4-8tRxLzO+i4kcjnng+rvvOdbP8qM"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.451Z",
  "path": "/finance/products/52/wilayas?from=2026-12-31&to=2027-01-02"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/finance/products/52/wilayas?from=2026-12-31&to=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"5d-obbMju4ox+0nn56mCF4dtrlJMjI"
date: Sat, 02 Jan 2027 09:39:30 GMT

{
  "statusCode": 404,
  "code": "finance.product-not-found",
  "message": "This product was not found."
}
```

### With `finance.profit.view` only: no profit

```http
GET http://127.0.0.1:23100/finance/products/52/wilayas?from=2026-12-31&to=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"8d-vl4IiGuHgveQA2JLTCNeI4tvlXc"
date: Sat, 02 Jan 2027 09:39:32 GMT

{
  "productName": "Synthetic scarf",
  "rows": [
    {
      "wilayaCode": "16",
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 1500
    }
  ]
}
```

