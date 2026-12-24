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
    "261911315855970304",
    "261911317772767232",
    "261911319622455296",
    "261911321388257280"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"dc-ZqLUVJ9aNH2lZFyPRS4W33HYTSQ"

{
  "batchId": "261911383883386880",
  "results": [
    {
      "id": "261911315855970304",
      "status": "open"
    },
    {
      "id": "261911317772767232",
      "status": "open"
    },
    {
      "id": "261911319622455296",
      "status": "open"
    },
    {
      "id": "261911321388257280",
      "status": "open"
    }
  ]
}
```

### Every order is done

```http
GET http://127.0.0.1:23100/orders/tracking/actions/261911383883386880
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"dc-6ieeLnBn5BZnpuOTJfa64fgaBFY"

{
  "batchId": "261911383883386880",
  "results": [
    {
      "id": "261911315855970304",
      "status": "done"
    },
    {
      "id": "261911317772767232",
      "status": "done"
    },
    {
      "id": "261911319622455296",
      "status": "done"
    },
    {
      "id": "261911321388257280",
      "status": "done"
    }
  ]
}
```

