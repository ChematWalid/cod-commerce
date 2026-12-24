# POST /orders/labels and GET /orders/labels/:id

One PDF of our own labels, a page per order, made by the worker (`orders.print-labels`).

### Two parcels: 202, queued

```http
POST http://127.0.0.1:23100/orders/labels
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261385643106504704",
    "261385637347725312"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"4a-Z9dvF8r0eBRNXW2ftubKaefWnF8"

{
  "id": "<LABEL_JOB>",
  "status": "queued",
  "file": null,
  "errorCode": null
}
```

### Done, with a private link (signature redacted)

```http
GET http://127.0.0.1:23100/orders/labels/<LABEL_JOB>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"29c-7WKMAhVe1sywyzBC9DkZNwWRnoY"

{
  "id": "<LABEL_JOB>",
  "status": "done",
  "file": {
    "url": "http://127.0.0.1:23900/cod-private/documents/b/<BUSINESS_DEMO>/labels/<LABEL_JOB>/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261223T065339Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22labels-<LABEL_JOB>.pdf%22&response-content-type=application%2Fpdf&x-id=GetObject",
    "expiresAt": "2026-12-23T07:53:39.292Z"
  },
  "errorCode": null
}
```

### Another business's job: 404

```http
GET http://127.0.0.1:23100/orders/labels/<LABEL_JOB>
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

### Barcode of page 1 (order #00000013)

```console
$ zbarimg -q --raw label-ar.png
#00000013
```

### Barcode of page 2 (order #00000012)

```console
$ zbarimg -q --raw label-long.png
#00000012
```

