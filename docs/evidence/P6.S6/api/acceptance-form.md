# GET /orders/:id/acceptance

What staff see before they say what the buyer kept. Needs `orders.acceptance.record` or `orders.acceptance.correct`.

### Three shirts delivered, 3 500 with the delivery; nothing recorded yet

```http
GET http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-tup70vUIL9WVDWkBVwYA4hSSKU8"
date: Tue, 29 Dec 2026 11:00:02 GMT

{
  "blocked": null,
  "asks": "kept-units",
  "acceptanceId": null,
  "version": null,
  "total": 3500,
  "shipping": 500,
  "isExchange": false,
  "cash": null,
  "units": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "label": "Synthetic linen shirt",
      "packLabel": null,
      "ordered": 3,
      "kept": 3
    }
  ]
}
```

### An exchange: nobody types its cash

```http
GET http://127.0.0.1:23100/orders/<ORDER_SWAPPED>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"fc-qWywzu9hHnCGe/K57ILJDrfhMNw"
date: Tue, 29 Dec 2026 11:00:02 GMT

{
  "blocked": null,
  "asks": "kept-units",
  "acceptanceId": null,
  "version": null,
  "total": 2500,
  "shipping": 500,
  "isExchange": true,
  "cash": null,
  "units": [
    {
      "itemId": "263621755464060928",
      "componentId": null,
      "label": "Synthetic cap",
      "packLabel": null,
      "ordered": 2,
      "kept": 2
    }
  ]
}
```

### A parcel that came back: only the cash is asked

```http
GET http://127.0.0.1:23100/orders/<ORDER_CAME_BACK>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-/5pRcBT2adp41jjUsuFKF+i1nA4"
date: Tue, 29 Dec 2026 11:00:02 GMT

{
  "blocked": null,
  "asks": "cash-only",
  "acceptanceId": null,
  "version": null,
  "total": 3500,
  "shipping": 500,
  "isExchange": false,
  "cash": null,
  "units": [
    {
      "itemId": "263621729220300800",
      "componentId": null,
      "label": "Synthetic velvet shirt",
      "packLabel": null,
      "ordered": 3,
      "kept": 0
    }
  ]
}
```

### Another business: 404

```http
GET http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"54-zwEvJMksoD+ocNWONFcjpIsqS8M"
date: Tue, 29 Dec 2026 11:00:02 GMT

{
  "statusCode": 404,
  "code": "returns.not-found",
  "message": "Order or return not found."
}
```

### A member without either key: 403

```http
GET http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8f-qqsJJ3D8qOzG+jp8PKAIQq0s91k"
date: Tue, 29 Dec 2026 11:00:03 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T11:00:03.515Z",
  "path": "/orders/<ORDER_KEPT>/acceptance"
}
```

### After it was recorded: two kept, 2 500 collected

```http
GET http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"125-V2QdnfFc2rjV/GMR27gRt99EbK4"
date: Tue, 29 Dec 2026 11:00:06 GMT

{
  "blocked": null,
  "asks": "kept-units",
  "acceptanceId": "<ACCEPTANCE>",
  "version": "<ACCEPTANCE>",
  "total": 3500,
  "shipping": 500,
  "isExchange": false,
  "cash": 2500,
  "units": [
    {
      "itemId": "<LINE_OF_KEPT>",
      "componentId": null,
      "label": "Synthetic linen shirt",
      "packLabel": null,
      "ordered": 3,
      "kept": 2
    }
  ]
}
```

### The exchange after it was recorded: nothing was collected

```http
GET http://127.0.0.1:23100/orders/<ORDER_SWAPPED>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"119-wl6hYQLwsaD8zk/uH6444SLl8JQ"
date: Tue, 29 Dec 2026 11:00:09 GMT

{
  "blocked": null,
  "asks": "kept-units",
  "acceptanceId": "263622112269307904",
  "version": "263622112269307904",
  "total": 2500,
  "shipping": 500,
  "isExchange": true,
  "cash": 0,
  "units": [
    {
      "itemId": "263621755464060928",
      "componentId": null,
      "label": "Synthetic cap",
      "packLabel": null,
      "ordered": 2,
      "kept": 1
    }
  ]
}
```

### The returned parcel after its cash was recorded

```http
GET http://127.0.0.1:23100/orders/<ORDER_PAID_BACK>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"125-ziFSdjN8ytQeXQRcAGQ7mPCe2zA"
date: Tue, 29 Dec 2026 11:00:09 GMT

{
  "blocked": null,
  "asks": "cash-only",
  "acceptanceId": "263622113661816832",
  "version": "263622113661816832",
  "total": 3500,
  "shipping": 500,
  "isExchange": false,
  "cash": 500,
  "units": [
    {
      "itemId": "263621732458303488",
      "componentId": null,
      "label": "Synthetic flannel shirt",
      "packLabel": null,
      "ordered": 3,
      "kept": 0
    }
  ]
}
```

