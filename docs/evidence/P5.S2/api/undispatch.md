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
    "261385646789103616"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"6d-tt87Dbb6F/rw7zZKn/kPPod2Wsc"

{
  "batchId": null,
  "results": [
    {
      "id": "261385646789103616",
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
    "261385646789103616",
    "261385619421270016"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"9b-3IWdYJM42EvpYpzr1cmN7jb0/ZE"

{
  "batchId": null,
  "results": [
    {
      "id": "261385646789103616",
      "status": "done"
    },
    {
      "id": "261385619421270016",
      "status": "failed",
      "code": "tracking.stage-not-eligible"
    }
  ]
}
```

