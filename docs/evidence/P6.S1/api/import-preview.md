# POST /inventory/imports/:id/preview

What a sheet would change, and the rows it leaves out. Writes nothing.

### One change, one row left out

```http
POST http://127.0.0.1:23100/inventory/imports/264736059173113856/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1c3-ny1GtaUgLj1XANK/I0Z0Jdx8Xi0"
date: Fri, 01 Jan 2027 12:46:35 GMT

{
  "importId": "264736059173113856",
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
POST http://127.0.0.1:23100/inventory/imports/264736060901167104/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"151-dURAd2UPE4QqUfa4gLsQmkoLkCQ"
date: Fri, 01 Jan 2027 12:46:35 GMT

{
  "importId": "264736060901167104",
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
POST http://127.0.0.1:23100/inventory/imports/264736062327230464/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"9e-S8IWKF/PKdh6FIff67asri5UqFk"
date: Fri, 01 Jan 2027 12:46:35 GMT

{
  "statusCode": 404,
  "code": "inventory.sheet-not-found",
  "message": "This file was not found. It may have been applied already, or have expired. Upload it again."
}
```

### A price column without inventory.buy-prices: 403

```http
POST http://127.0.0.1:23100/inventory/imports/264736062327230464/preview
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"ad-tpHmbPM7V0OXZT83xVa2esLRokE"
date: Fri, 01 Jan 2027 12:46:36 GMT

{
  "statusCode": 403,
  "code": "inventory.sheet-price-forbidden",
  "message": "This sheet has purchase prices you may not change. Remove the “price” column and upload it again."
}
```

