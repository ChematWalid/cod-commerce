# GET /finance/products/:id/ads

What a product earned with each ad. Needs `finance.profit.view`; profit and what an ad cost need `inventory.buy-prices`.

### The scarf

```http
GET http://127.0.0.1:23100/finance/products/52/ads?from=2026-12-31&to=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2b5-QJp5WiGJ2orG5ZRZcLWdoqcMgGw"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "productName": "Synthetic scarf",
  "unlisted": 0,
  "rows": [
    {
      "adId": "120210000000000001",
      "campaign": "Winter scarves",
      "orders": 1,
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 1500,
      "adCost": 1200,
      "costPerOrder": 1200,
      "profitAfterAds": 775,
      "incomplete": true
    },
    {
      "adId": "120210000000000002",
      "campaign": "Spring scarves",
      "orders": 1,
      "delivered": 0,
      "deliveryRate": null,
      "collected": 0,
      "adCost": 800,
      "costPerOrder": 800,
      "profitAfterAds": -800,
      "incomplete": false
    },
    {
      "adId": null,
      "campaign": null,
      "orders": 1,
      "delivered": 0,
      "deliveryRate": null,
      "collected": 0,
      "adCost": null,
      "costPerOrder": null,
      "profitAfterAds": 0,
      "incomplete": false
    }
  ],
  "breakEven": 558,
  "withoutOrder": {
    "profit": -300,
    "incomplete": false
  }
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/products/52/ads?from=2026-12-31&to=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"a0-HpAIsrXi0wWEYddWvblv9SU8KOY"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.490Z",
  "path": "/finance/products/52/ads?from=2026-12-31&to=2027-01-02"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/finance/products/52/ads?from=2026-12-31&to=2027-01-02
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

### With `finance.profit.view` only: neither profit nor what an ad cost

```http
GET http://127.0.0.1:23100/finance/products/52/ads?from=2026-12-31&to=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"199-XtkIBopns4KYp4rdkIKsYrOUbug"
date: Sat, 02 Jan 2027 09:39:32 GMT

{
  "productName": "Synthetic scarf",
  "unlisted": 0,
  "rows": [
    {
      "adId": "120210000000000001",
      "campaign": "Winter scarves",
      "orders": 1,
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 1500
    },
    {
      "adId": "120210000000000002",
      "campaign": "Spring scarves",
      "orders": 1,
      "delivered": 0,
      "deliveryRate": null,
      "collected": 0
    },
    {
      "adId": null,
      "campaign": null,
      "orders": 1,
      "delivered": 0,
      "deliveryRate": null,
      "collected": 0
    }
  ]
}
```

