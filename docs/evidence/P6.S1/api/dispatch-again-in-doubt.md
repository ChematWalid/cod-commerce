# POST /orders/dispatch, again while a parcel is in doubt

A second parcel may double the first one, so `retryUnanswered` also needs `orders.parcels.settle-doubt`.

### A member who dispatches, without that key: the order is refused

```http
POST http://127.0.0.1:23100/orders/dispatch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "<ORDER_UNSURE>"
  ],
  "agentId": "<ACCOUNT_ENDS_CARRIER>",
  "retryUnanswered": true
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"8c-Nl3Dci84yKEz9TVl0CVfaG/B3qQ"
date: Fri, 01 Jan 2027 13:03:03 GMT

{
  "dispatchBatchId": "264740206496714752",
  "preflightFailures": [
    {
      "codOrderId": "<ORDER_UNSURE>",
      "reason": "resendNotAllowed",
      "detail": null
    }
  ]
}
```

