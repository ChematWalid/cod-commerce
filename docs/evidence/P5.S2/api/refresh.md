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
    "261366982127915008",
    "261366957842894848"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"c1-GStq2y+b82A1cDSml4lOUJSX/ho"

{
  "batchId": null,
  "results": [
    {
      "id": "261366982127915008",
      "status": "failed",
      "code": "tracking.action-not-supported"
    },
    {
      "id": "261366957842894848",
      "status": "failed",
      "code": "tracking.parcel-finished"
    }
  ]
}
```

