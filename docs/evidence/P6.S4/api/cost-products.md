# GET /finance/cost-products

Finds the product of a cost or ad spend: id, name and store only. Needs one of the permissions to add or correct costs or ad spend.

### By a part of the name: no price, no stock

```http
GET http://127.0.0.1:23100/finance/cost-products?q=scarf
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"60-I+QC6CyS/ah3VQ025+MtRBPulfs"
date: Sat, 02 Jan 2027 09:39:26 GMT

{
  "rows": [
    {
      "id": "52",
      "name": "Synthetic scarf",
      "storeId": "<STORE_DEMO>"
    }
  ],
  "nextCursor": null
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/cost-products?storeId=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"9b-CPjNwLBlWeEV3YRT70kyz66Xzas"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.014Z",
  "path": "/finance/cost-products?storeId=<STORE_DEMO>"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/finance/cost-products?storeId=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"59-9/igCvNsWXRUq+3Lk01egTHYnS0"
date: Sat, 02 Jan 2027 09:39:30 GMT

{
  "statusCode": 404,
  "code": "finance.store-not-found",
  "message": "This store was not found."
}
```

