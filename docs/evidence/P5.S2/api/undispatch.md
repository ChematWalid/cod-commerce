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
    "261367036070858752"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"6d-jEB2YTdp9wJTXjkIHVVnIZ5n1Sc"

{
  "batchId": null,
  "results": [
    {
      "id": "261367036070858752",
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
    "261367036070858752",
    "261366989249843200"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"9b-6kNDflIE5hFCjHap2mSNdxnRd/g"

{
  "batchId": null,
  "results": [
    {
      "id": "261367036070858752",
      "status": "done"
    },
    {
      "id": "261366989249843200",
      "status": "failed",
      "code": "tracking.stage-not-eligible"
    }
  ]
}
```

