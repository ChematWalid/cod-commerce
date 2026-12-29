# POST /inventory/imports/:id/confirm

Sets the counts, prices and low-stock levels the member saw in the preview. A row whose stock moved since is left alone. One request applies up to 100 changes; while `nextAfter` is a number, the next one sends it as `after`.

### Applied

```http
POST http://127.0.0.1:23100/inventory/imports/263462042919243776/confirm
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "etag": "\"4ff464de43a88076cb9f20d9fab673ce\"",
  "seen": {
    "70": "kzv0xYNlCSbqEQIS"
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"c1-3tKo/a1MPxvwA6Lw0saYoJiHFiI"
date: Tue, 29 Dec 2026 00:24:06 GMT

{
  "appliedCount": 1,
  "unchangedCount": 0,
  "leftCount": 0,
  "nextAfter": null,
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

### Confirmed again: the file is gone, 404

```http
POST http://127.0.0.1:23100/inventory/imports/263462042919243776/confirm
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "etag": "\"4ff464de43a88076cb9f20d9fab673ce\"",
  "seen": {
    "70": "kzv0xYNlCSbqEQIS"
  }
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"9e-S8IWKF/PKdh6FIff67asri5UqFk"
date: Tue, 29 Dec 2026 00:24:06 GMT

{
  "statusCode": 404,
  "code": "inventory.sheet-not-found",
  "message": "This file was not found. It may have been applied already, or have expired. Upload it again."
}
```

### Left alone, because one unit came in after the preview

```http
POST http://127.0.0.1:23100/inventory/imports/263462045200945152/confirm
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "etag": "\"841c49c46eae52fc9bd49a3c5f8d7897\"",
  "seen": {
    "70": "WlZYuYHy6qRlGH11"
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"a4-TKbQxoyk8F39IFiJ1/T7WcMQzhs"
date: Tue, 29 Dec 2026 00:24:06 GMT

{
  "appliedCount": 0,
  "unchangedCount": 0,
  "leftCount": 0,
  "nextAfter": null,
  "problems": [
    {
      "row": 2,
      "variantId": "70",
      "sku": "",
      "name": "Synthetic cap",
      "problem": "stock-moved"
    }
  ]
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/imports/263462047155490816/confirm
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "etag": "\"841c49c46eae52fc9bd49a3c5f8d7897\"",
  "seen": {
    "70": "WlZYuYHy6qRlGH11"
  }
}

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

