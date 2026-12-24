# POST /orders/undispatch with an Elogistia account

The worker cancels the parcel at the carrier; the order is Confirmed again.

### Ask: 202

```http
POST http://127.0.0.1:23100/orders/undispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261831532627365888"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"58-4786b8/LDUQV3QFmub2dc1dG5vo"

{
  "batchId": "261831542903410688",
  "results": [
    {
      "id": "261831532627365888",
      "status": "open"
    }
  ]
}
```

### The carrier has cancelled it

```http
GET http://127.0.0.1:23100/orders/tracking/actions/261831542903410688
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"58-jiDrOG+m9BkACo7tARPMoSvJlfw"

{
  "batchId": "261831542903410688",
  "results": [
    {
      "id": "261831532627365888",
      "status": "done"
    }
  ]
}
```

