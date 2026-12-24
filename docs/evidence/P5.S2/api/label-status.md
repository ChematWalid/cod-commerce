# PUT /orders/tracking/label-status

The business's own label on dispatched parcels; a null status clears it.

### Label two parcels

```http
PUT http://127.0.0.1:23100/orders/tracking/label-status
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261385610390933504",
    "261385614849478656"
  ],
  "statusId": "<LABEL>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"d-R6UGrf3oOm00wHyS4WYKMRmGTwU"

{
  "updated": 2
}
```

### Another business: 404, nothing written

```http
PUT http://127.0.0.1:23100/orders/tracking/label-status
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261385610390933504",
    "261385614849478656"
  ],
  "statusId": "<LABEL>"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"58-B329QoV7co/1W9/b8Ncz2i7WTzA"

{
  "statusCode": 404,
  "code": "tracking.label-status-not-found",
  "message": "Label not found."
}
```

