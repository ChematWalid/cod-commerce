# POST /orders/validate with an Ecotrack account

The worker tells the carrier that each parcel is ready.

### Ask: 202

```http
POST http://127.0.0.1:23100/orders/validate
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261856710652596224",
    "261856713039155200",
    "261856715320856576"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"b0-arScPSCxAq8cIHmJVyMpSVV62Ks"

{
  "batchId": "261856752834711552",
  "results": [
    {
      "id": "261856710652596224",
      "status": "open"
    },
    {
      "id": "261856713039155200",
      "status": "open"
    },
    {
      "id": "261856715320856576",
      "status": "open"
    }
  ]
}
```

### Every order is done

```http
GET http://127.0.0.1:23100/orders/tracking/actions/261856752834711552
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b0-3P+DndxebWuf6JbWhqwCL+myxL0"

{
  "batchId": "261856752834711552",
  "results": [
    {
      "id": "261856710652596224",
      "status": "done"
    },
    {
      "id": "261856713039155200",
      "status": "done"
    },
    {
      "id": "261856715320856576",
      "status": "done"
    }
  ]
}
```

