# POST /inventory/imports/:id/confirm

Sets the counts, prices and low-stock levels the member saw in the preview. A row whose stock moved since is left alone. One request applies up to 100 changes; while `nextAfter` is a number, the next one sends it as `after`.

### Applied

```http
POST http://127.0.0.1:23100/inventory/imports/263640832123342848/confirm
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "etag": "\"ba9e8dfadaac1bba404ee8367bb9ac0d\"",
  "seen": {
    "74": "kzv0xYNlCSbqEQIS"
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"c1-c8KZLmCZE7aGb2ooNCM9gUIyrq0"
date: Tue, 29 Dec 2026 12:14:32 GMT

{
  "appliedCount": 1,
  "unchangedCount": 0,
  "leftCount": 0,
  "nextAfter": null,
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

### Confirmed again: the file is gone, 404

```http
POST http://127.0.0.1:23100/inventory/imports/263640832123342848/confirm
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "etag": "\"ba9e8dfadaac1bba404ee8367bb9ac0d\"",
  "seen": {
    "74": "kzv0xYNlCSbqEQIS"
  }
}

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

### Left alone, because one unit came in after the preview

```http
POST http://127.0.0.1:23100/inventory/imports/263640834451181568/confirm
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "etag": "\"3c6ab9c9d024f24c03213bedcf1d6829\"",
  "seen": {
    "74": "WlZYuYHy6qRlGH11"
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"a4-aT2oGy3KfIOgYtGwf8jsQDrmihc"
date: Tue, 29 Dec 2026 12:14:33 GMT

{
  "appliedCount": 0,
  "unchangedCount": 0,
  "leftCount": 0,
  "nextAfter": null,
  "problems": [
    {
      "row": 2,
      "variantId": "74",
      "sku": "",
      "name": "Synthetic cap",
      "problem": "stock-moved"
    }
  ]
}
```

### Another business: 404

```http
POST http://127.0.0.1:23100/inventory/imports/263640836271509504/confirm
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "etag": "\"3c6ab9c9d024f24c03213bedcf1d6829\"",
  "seen": {
    "74": "WlZYuYHy6qRlGH11"
  }
}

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

