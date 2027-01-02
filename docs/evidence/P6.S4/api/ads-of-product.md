# GET /finance/ads-spend/ads

The ads that brought orders of a product. Needs `finance.ad-spend.record`.

### The ads of the scarf

```http
GET http://127.0.0.1:23100/finance/ads-spend/ads?productId=52
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"8e-N1sWzQ7qNDNMfk25pMI60KAdkOA"
date: Sat, 02 Jan 2027 09:39:26 GMT

{
  "rows": [
    {
      "adId": "120210000000000001",
      "campaign": "Winter scarves"
    },
    {
      "adId": "120210000000000002",
      "campaign": "Spring scarves"
    }
  ],
  "hasMore": false
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/ads-spend/ads?productId=52
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8d-Vm+swnCn6GtytlZ667c61QeeC0Q"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.054Z",
  "path": "/finance/ads-spend/ads?productId=52"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/finance/ads-spend/ads?productId=52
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

