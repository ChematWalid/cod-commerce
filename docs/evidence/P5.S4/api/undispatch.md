# POST /orders/undispatch with a Yalidine account

The worker cancels the parcel at the carrier; the order is Confirmed again.

### Ask: 202

```http
POST http://127.0.0.1:23100/orders/undispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261701716120965120"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"58-vt9g790M/PtOY64BL8OwGhuWrE0"

{
  "batchId": "261701726506061824",
  "results": [
    {
      "id": "261701716120965120",
      "status": "open"
    }
  ]
}
```

### The carrier has cancelled it

```http
GET http://127.0.0.1:23100/orders/tracking/actions/261701726506061824
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"58-hxMsaOV0hvtsd3T2MyeUdx6ndj8"

{
  "batchId": "261701726506061824",
  "results": [
    {
      "id": "261701716120965120",
      "status": "done"
    }
  ]
}
```

