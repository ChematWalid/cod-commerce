# GET /orders/tracking/actions/:batchId

Where a batch stands, for its requester only. The batch is planted by SQL: the Private Courier has no network, so no request of this run queued one.

### The requester's finished batch

```http
GET http://127.0.0.1:23100/orders/tracking/actions/8000000000000000002
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"59-N9cm77MYa7g1MDTUwq1U70GA5Zc"

{
  "batchId": "8000000000000000002",
  "results": [
    {
      "id": "261706805057425408",
      "status": "done"
    }
  ]
}
```

### Another business: 404

```http
GET http://127.0.0.1:23100/orders/tracking/actions/8000000000000000002
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"53-CSsg8GukeXZMDvXaV2I3+V8iHmw"

{
  "statusCode": 404,
  "code": "tracking.batch-not-found",
  "message": "Request not found."
}
```

