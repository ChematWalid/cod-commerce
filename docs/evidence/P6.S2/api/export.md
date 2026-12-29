# GET /inventory/export

With two open locations the file has a `location` column, one row per size and location.

### As CSV

```http
GET http://127.0.0.1:23100/inventory/export?format=csv
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: text/csv
content-disposition: attachment; filename="stock.csv"
date: Tue, 29 Dec 2026 11:18:18 GMT

variant_id,sku,name,location,quantity,low_quantity,price
73,,Synthetic linen bag - Red,Demo Store,11,,
73,,Synthetic linen bag - Red,Oran depot,8,,
73,,Synthetic linen bag - Red,محل باب الوادي,0,,
74,,Synthetic linen bag - Blue,Demo Store,7,,
74,,Synthetic linen bag - Blue,Oran depot,0,,
74,,Synthetic linen bag - Blue,محل باب الوادي,3,,
```

