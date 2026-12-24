# POST /orders/undispatch

Takes parcels back before they leave; the order is Confirmed again (`orders.dispatch`).

### Another business: each order not found

```http
POST http://127.0.0.1:23100/orders/undispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261706821964664832"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"6d-9Y49RnlhDmdcoAqnGTbivtbWYnU"

{
  "batchId": null,
  "results": [
    {
      "id": "261706821964664832",
      "status": "failed",
      "code": "tracking.parcel-not-found"
    }
  ]
}
```

### One to take back and one already on the road

```http
POST http://127.0.0.1:23100/orders/undispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261706821964664832",
    "261706809272700928"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"9b-7RWjUGb8cNTPjLkwCvJnz8sVHwE"

{
  "batchId": null,
  "results": [
    {
      "id": "261706821964664832",
      "status": "done"
    },
    {
      "id": "261706809272700928",
      "status": "failed",
      "code": "tracking.stage-not-eligible"
    }
  ]
}
```

