# GET /inventory/export

The active store's counted stock as a file (`format=csv` or `xlsx`), at most 10,000 rows. Needs `inventory.stock.export` and `inventory.stock.view`; the price column also `inventory.buy-prices`.

### As CSV

```http
GET http://127.0.0.1:23100/inventory/export?format=csv
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: text/csv
content-disposition: attachment; filename="stock.csv"
date: Tue, 29 Dec 2026 05:13:50 GMT

variant_id,sku,name,quantity,low_quantity,price
77,,Synthetic full shelf,2147483647,2,900
76,,Synthetic owned goods,7,,700
74,,Synthetic cap,0,,
73,,Synthetic shirt,7,3,1100
```

### Without inventory.buy-prices: no price column

```http
GET http://127.0.0.1:23100/inventory/export?format=csv
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: text/csv
content-disposition: attachment; filename="stock.csv"
date: Tue, 29 Dec 2026 05:13:51 GMT

variant_id,sku,name,quantity,low_quantity
77,,Synthetic full shelf,2147483647,2
76,,Synthetic owned goods,7,
74,,Synthetic cap,0,
73,,Synthetic shirt,7,3
```

### Without inventory.stock.view: 403

```http
GET http://127.0.0.1:23100/inventory/export?format=csv
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"86-ylfJ5yJ3EmzMZNll/vsBuKcfEKQ"
date: Tue, 29 Dec 2026 05:13:52 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T05:13:52.384Z",
  "path": "/inventory/export?format=csv"
}
```

