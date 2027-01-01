# GET /orders/:id/acceptance

What staff see before they say what the buyer kept. Needs `orders.acceptance.record` or `orders.acceptance.correct`.

### Three shirts delivered, 3 500 with the delivery; nothing recorded yet

```http
GET http://127.0.0.1:23100/orders/<ORDER_KEPT>/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-BhX3fAcPNuUmAdkElzbhv66SJ10"
date: Fri, 01 Jan 2027 18:20:05 GMT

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
etag: W/"fc-kfBvFIbUdK2TaQvzWchkVpLmj0s"
date: Fri, 01 Jan 2027 18:20:05 GMT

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
      "itemId": "264819209144369152",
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
etag: W/"105-qqzqPGncQe6rAjH5Z90iPjIGtxk"
date: Fri, 01 Jan 2027 18:20:05 GMT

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
      "itemId": "264819172020584448",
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
date: Fri, 01 Jan 2027 18:20:05 GMT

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
etag: W/"8f-tFqf7cNVuB5ujMUvi0f0Kiqr7bc"
date: Fri, 01 Jan 2027 18:20:06 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T18:20:06.353Z",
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
etag: W/"125-fRAQMMVAHoTqfUAUotcppmvUgV0"
date: Fri, 01 Jan 2027 18:20:09 GMT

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
etag: W/"119-JpIm5AmGoRHXf3r2nNu0vWsp2XA"
date: Fri, 01 Jan 2027 18:20:13 GMT

{
  "blocked": null,
  "asks": "kept-units",
  "acceptanceId": "264820023191666688",
  "version": "264820023191666688",
  "total": 2500,
  "shipping": 500,
  "isExchange": true,
  "cash": 0,
  "units": [
    {
      "itemId": "264819209144369152",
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
etag: W/"126-X7h4ChOcqHHAPGHhSOJ7EUDc5Iw"
date: Fri, 01 Jan 2027 18:20:14 GMT

{
  "blocked": null,
  "asks": "kept-units",
  "acceptanceId": "264820025574031360",
  "version": "264820025574031360",
  "total": 3500,
  "shipping": 500,
  "isExchange": false,
  "cash": 3500,
  "units": [
    {
      "itemId": "264819146305306624",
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
etag: W/"125-lYfQCx8Tn70NzE3MtcljzoTiZDM"
date: Fri, 01 Jan 2027 18:20:14 GMT

{
  "blocked": null,
  "asks": "cash-only",
  "acceptanceId": "264820026538721280",
  "version": "264820026538721280",
  "total": 3500,
  "shipping": 500,
  "isExchange": false,
  "cash": 500,
  "units": [
    {
      "itemId": "264819176210694144",
      "componentId": null,
      "label": "Synthetic flannel shirt",
      "packLabel": null,
      "ordered": 3,
      "kept": 0
    }
  ]
}
```

