# POST /inventory/imports/:id/preview

What a sheet would change, and the rows it leaves out. Writes nothing.

### One change, one row left out

```http
POST http://127.0.0.1:23100/inventory/imports/263462042919243776/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1c3-m24gic5KxcOvn5yvEOzX/Jpvg7A"
date: Tue, 29 Dec 2026 00:24:06 GMT

{
  "importId": "263462042919243776",
  "etag": "\"4ff464de43a88076cb9f20d9fab673ce\"",
  "unchangedCount": 0,
  "keptLowQuantityCount": 1,
  "changes": [
    {
      "row": 2,
      "variantId": "70",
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
      "variantId": "69",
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
POST http://127.0.0.1:23100/inventory/imports/263462045200945152/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"151-vovwBlal6Xrp/LFBMEK4G/68zFM"
date: Tue, 29 Dec 2026 00:24:06 GMT

{
  "importId": "263462045200945152",
  "etag": "\"841c49c46eae52fc9bd49a3c5f8d7897\"",
  "unchangedCount": 0,
  "keptLowQuantityCount": 1,
  "changes": [
    {
      "row": 2,
      "variantId": "70",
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
POST http://127.0.0.1:23100/inventory/imports/263462047155490816/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"9e-S8IWKF/PKdh6FIff67asri5UqFk"
date: Tue, 29 Dec 2026 00:24:07 GMT

{
  "statusCode": 404,
  "code": "inventory.sheet-not-found",
  "message": "This file was not found. It may have been applied already, or have expired. Upload it again."
}
```

### A price column without inventory.buy-prices: 403

```http
POST http://127.0.0.1:23100/inventory/imports/263462047155490816/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"ad-tpHmbPM7V0OXZT83xVa2esLRokE"
date: Tue, 29 Dec 2026 00:24:07 GMT

{
  "statusCode": 403,
  "code": "inventory.sheet-price-forbidden",
  "message": "This sheet has purchase prices you may not change. Remove the “price” column and upload it again."
}
```

