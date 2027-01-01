# POST /inventory/imports/:id/preview

What a sheet would change, and the rows it leaves out. Writes nothing.

### One change, one row left out

```http
POST http://127.0.0.1:23100/inventory/imports/263640832123342848/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1c3-cxbs+F9e6sNwIzI51Z8aSwXPsxU"
date: Tue, 29 Dec 2026 12:14:32 GMT

{
  "importId": "263640832123342848",
  "etag": "\"ba9e8dfadaac1bba404ee8367bb9ac0d\"",
  "unchangedCount": 0,
  "keptLowQuantityCount": 1,
  "changes": [
    {
      "row": 2,
      "variantId": "74",
      "sku": "",
      "name": "Synthetic cap",
      "now": {
        "quantity": 0,
        "lowQuantity": null,
        "price": null
      },
      "next": {
        "quantity": 7,
        "lowQuantity": 2,
        "price": 800
      },
      "version": "kzv0xYNlCSbqEQIS"
    }
  ],
  "problems": [
    {
      "row": 3,
      "variantId": "73",
      "sku": "",
      "name": "Synthetic shirt",
      "problem": "not-a-whole-number",
      "column": "quantity"
    }
  ]
}
```

### Seven now, twenty next

```http
POST http://127.0.0.1:23100/inventory/imports/263640834451181568/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"151-j4RmCTHAJvDf6U7izomrv1iWuqk"
date: Tue, 29 Dec 2026 12:14:33 GMT

{
  "importId": "263640834451181568",
  "etag": "\"3c6ab9c9d024f24c03213bedcf1d6829\"",
  "unchangedCount": 0,
  "keptLowQuantityCount": 1,
  "changes": [
    {
      "row": 2,
      "variantId": "74",
      "sku": "",
      "name": "Synthetic cap",
      "now": {
        "quantity": 7,
        "lowQuantity": 2,
        "price": 800
      },
      "next": {
        "quantity": 20,
        "lowQuantity": 2,
        "price": 800
      },
      "version": "WlZYuYHy6qRlGH11"
    }
  ],
  "problems": []
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/imports/263640836271509504/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"9e-S8IWKF/PKdh6FIff67asri5UqFk"
date: Tue, 29 Dec 2026 12:14:33 GMT

{
  "statusCode": 404,
  "code": "inventory.sheet-not-found",
  "message": "This file was not found. It may have been applied already, or have expired. Upload it again."
}
```

### A price column without inventory.buy-prices: 403

```http
POST http://127.0.0.1:23100/inventory/imports/263640836271509504/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"ad-tpHmbPM7V0OXZT83xVa2esLRokE"
date: Tue, 29 Dec 2026 12:14:34 GMT

{
  "statusCode": 403,
  "code": "inventory.sheet-price-forbidden",
  "message": "This sheet has purchase prices you may not change. Remove the “price” column and upload it again."
}
```

