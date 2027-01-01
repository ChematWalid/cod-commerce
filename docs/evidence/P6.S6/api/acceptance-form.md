# GET /orders/:id/acceptance

What staff see before they say what the buyer kept. Needs `orders.acceptance.record` or `orders.acceptance.correct`.

### Three shirts delivered, 3 500 with the delivery; nothing recorded yet

```http
GET http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-gC6UUWJ8rwuwgTfIJHAbm/kBWLs"
date: Fri, 01 Jan 2027 18:55:03 GMT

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
etag: W/"fc-FaWBlmD9UHOvPApZTZs8SVZgOP8"
date: Fri, 01 Jan 2027 18:55:03 GMT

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
      "itemId": "264827837926604800",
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
etag: W/"105-97tIeRX2OFjxv3+Z8NWcZ0yE0rw"
date: Fri, 01 Jan 2027 18:55:03 GMT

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
      "itemId": "264827800509218816",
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
date: Fri, 01 Jan 2027 18:55:03 GMT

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
etag: W/"8f-eeQGScKoLD6vibsX/YFI6ksLsls"
date: Fri, 01 Jan 2027 18:55:04 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T18:55:04.366Z",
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
etag: W/"125-0PYMykSHYGE1ut7vN6k+kn/69xw"
date: Fri, 01 Jan 2027 18:55:07 GMT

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
etag: W/"119-snqoWqHzUQcDpAWATyBqAtEeQGk"
date: Fri, 01 Jan 2027 18:55:12 GMT

{
  "blocked": null,
  "asks": "kept-units",
  "acceptanceId": "264828823944560640",
  "version": "264828823944560640",
  "total": 2500,
  "shipping": 500,
  "isExchange": true,
  "cash": 0,
  "units": [
    {
      "itemId": "264827837926604800",
      "componentId": null,
      "label": "Synthetic cap",
      "packLabel": null,
      "ordered": 2,
      "kept": 1
    }
  ]
}
```

### The order whose buyer kept everything: an ordinary one, paid in full

```http
GET http://127.0.0.1:23100/orders/<ORDER_WHOLE>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"126-MwSxIU0kAdqXYh2QTSpBpHEEN8U"
date: Fri, 01 Jan 2027 18:55:12 GMT

{
  "blocked": null,
  "asks": "kept-units",
  "acceptanceId": "264828826381451264",
  "version": "264828826381451264",
  "total": 3500,
  "shipping": 500,
  "isExchange": false,
  "cash": 3500,
  "units": [
    {
      "itemId": "264827774768775168",
      "componentId": null,
      "label": "Synthetic jersey shirt",
      "packLabel": null,
      "ordered": 3,
      "kept": 3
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
etag: W/"125-8voUANLb2PN6DumU7B4yYFGESzA"
date: Fri, 01 Jan 2027 18:55:12 GMT

{
  "blocked": null,
  "asks": "cash-only",
  "acceptanceId": "264828827337752576",
  "version": "264828827337752576",
  "total": 3500,
  "shipping": 500,
  "isExchange": false,
  "cash": 500,
  "units": [
    {
      "itemId": "264827804648996864",
      "componentId": null,
      "label": "Synthetic flannel shirt",
      "packLabel": null,
      "ordered": 3,
      "kept": 0
    }
  ]
}
```

