# GET /orders/:id/acceptance

What staff see before they say what the buyer kept. Needs `orders.acceptance.record` or `orders.acceptance.correct`.

### Three shirts delivered, 3 500 with the delivery; nothing recorded yet

```http
GET http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-pclQdpT31P+UccJYFQFLerC+Y8E"
date: Fri, 01 Jan 2027 15:50:02 GMT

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
      "itemId": "264781421334237184",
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
GET http://127.0.0.1:23100/orders/264781476459974656/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"fc-PTvL8RwBgxm2PFY877luUXqhe5M"
date: Fri, 01 Jan 2027 15:50:02 GMT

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
      "itemId": "264781475721777152",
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
GET http://127.0.0.1:23100/orders/264781443996061696/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"105-nWk4FP3GKOn3hnSNFJs4EBON0Wc"
date: Fri, 01 Jan 2027 15:50:02 GMT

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
      "itemId": "264781443274641408",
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
GET http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"54-zwEvJMksoD+ocNWONFcjpIsqS8M"
date: Fri, 01 Jan 2027 15:50:03 GMT

{
  "statusCode": 404,
  "code": "returns.not-found",
  "message": "Order or return not found."
}
```

### A member without either key: 403

```http
GET http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8f-G8uiR4IlB9oqvEHmGiA5mo2lBps"
date: Fri, 01 Jan 2027 15:50:03 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T15:50:03.635Z",
  "path": "/orders/264781422374424576/acceptance"
}
```

### After it was recorded: two kept, 2 500 collected

```http
GET http://127.0.0.1:23100/orders/264781422374424576/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"125-mfdZL+IHr5/dM6T8fQMovG+F/i8"
date: Fri, 01 Jan 2027 15:50:06 GMT

{
  "blocked": null,
  "asks": "kept-units",
  "acceptanceId": "264782241903677440",
  "version": "264782241903677440",
  "total": 3500,
  "shipping": 500,
  "isExchange": false,
  "cash": 2500,
  "units": [
    {
      "itemId": "264781421334237184",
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
GET http://127.0.0.1:23100/orders/264781476459974656/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"119-4muWx+JfjJ5WJYofxVFP/uviJdQ"
date: Fri, 01 Jan 2027 15:50:09 GMT

{
  "blocked": null,
  "asks": "kept-units",
  "acceptanceId": "264782254926991360",
  "version": "264782254926991360",
  "total": 2500,
  "shipping": 500,
  "isExchange": true,
  "cash": 0,
  "units": [
    {
      "itemId": "264781475721777152",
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
GET http://127.0.0.1:23100/orders/264781447548637184/acceptance
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"125-g7AyIH/ohhmZh5QjHdcnDzIi5tc"
date: Fri, 01 Jan 2027 15:50:09 GMT

{
  "blocked": null,
  "asks": "cash-only",
  "acceptanceId": "264782256256585728",
  "version": "264782256256585728",
  "total": 3500,
  "shipping": 500,
  "isExchange": false,
  "cash": 500,
  "units": [
    {
      "itemId": "264781446818828288",
      "componentId": null,
      "label": "Synthetic flannel shirt",
      "packLabel": null,
      "ordered": 3,
      "kept": 0
    }
  ]
}
```

