# A large export: a job on the worker

Above 500 rows the request answers `queued` at once and a worker writes the file (D4207, D4209); the status endpoint follows it to `done` and a download link. The worker was stopped for the first calls, so the job is seen waiting, then started.

### Everything, CSV, 521 orders: queued, no link yet

```http
POST http://127.0.0.1:23100/orders/export
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "storeId": "254968356220706816",
  "scope": "all",
  "template": "everything",
  "format": "csv",
  "query": {
    "tab": "to-confirm"
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6d-uXXLc9hh5Fu1yyNy90lnVlPILQk"
date: Sat, 05 Dec 2026 13:56:40 GMT

{
  "id": "254969226060632064",
  "status": "queued",
  "format": "csv",
  "rowCount": 0,
  "downloadUrl": null,
  "errorCode": null
}
```

### The status while the worker is down: still queued

```http
GET http://127.0.0.1:23100/orders/exports/254969226060632064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"6d-uXXLc9hh5Fu1yyNy90lnVlPILQk"
date: Sat, 05 Dec 2026 13:56:40 GMT

{
  "id": "254969226060632064",
  "status": "queued",
  "format": "csv",
  "rowCount": 0,
  "downloadUrl": null,
  "errorCode": null
}
```

### The status once the worker has written it: done with its link and its row count

```http
GET http://127.0.0.1:23100/orders/exports/254969226060632064
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2aa-XNfYdu1MfcRwIcNugwXTG1+CLkM"
date: Sat, 05 Dec 2026 13:57:35 GMT

{
  "id": "254969226060632064",
  "status": "done",
  "format": "csv",
  "rowCount": 521,
  "downloadUrl": "http://127.0.0.1:23900/cod-private/exports/b/254968353460854784/s/254968356220706816/exports/254969226060632064/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261205T135735Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22orders-254968356220706816-2026-12-05.csv%22&response-content-type=text%2Fcsv&x-id=GetObject",
  "errorCode": null
}
```

### The download link: the first lines of the 521-order file

```http
GET http://127.0.0.1:23900/cod-private/exports/b/254968353460854784/s/254968356220706816/exports/254969226060632064/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261205T135735Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22orders-254968356220706816-2026-12-05.csv%22&response-content-type=text%2Fcsv&x-id=GetObject

HTTP/1.1 200 OK
etag: "c2c2a8bc377ef50e00f151b86e3ec8ba"
content-type: text/csv
content-disposition: attachment; filename="orders-254968356220706816-2026-12-05.csv"

Order number,Date,Status,Customer,Phone,Wilaya,Commune,Address,Delivery,Items,Subtotal,Discount,Delivery fee,Total,Offers and codes
#00000035,2026-12-05T13:54:38.536Z,pending,Karim Bouzid,0576061216,Alger,Alger Centre,Cite des Annassers bloc 4,home,1,3200,0,500,3700,
#70000001,2026-12-04T13:53:38.536Z,pending,Client 1,0501007919,Alger,Alger Centre,Cite des Annassers bloc 4,home,1,0,0,3700,3700,
#70000002,2026-12-04T13:52:38.536Z,pending,Client 2,0501015838,Alger,Alger Centre,Cite des Annassers bloc 4,home,1,0,0,3700,3700,
```

