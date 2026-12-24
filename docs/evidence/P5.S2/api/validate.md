# POST /orders/validate

Tells carriers the parcels are ready. The Private Courier has no validation.

### Answered per order

```http
POST http://127.0.0.1:23100/orders/validate
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261706800800206848"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"71-1cNtFJ2lh6q6tGqM1TbkTg4hWAU"

{
  "batchId": null,
  "results": [
    {
      "id": "261706800800206848",
      "status": "failed",
      "code": "tracking.action-not-supported"
    }
  ]
}
```

