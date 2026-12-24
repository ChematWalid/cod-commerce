# POST /orders/tracking/refresh

Asks carriers where parcels are. The Private Courier cannot be asked.

### Answered per order

```http
POST http://127.0.0.1:23100/orders/tracking/refresh
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261706805057425408",
    "261706792172523520"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"c1-t4D8G5rOEz3nzzupPTB4AVMy2iU"

{
  "batchId": null,
  "results": [
    {
      "id": "261706805057425408",
      "status": "failed",
      "code": "tracking.action-not-supported"
    },
    {
      "id": "261706792172523520",
      "status": "failed",
      "code": "tracking.parcel-finished"
    }
  ]
}
```

