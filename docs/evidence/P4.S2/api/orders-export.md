# POST /orders/export and GET /orders/exports/:id

An export of one store's orders, the list's query narrowed to it (D4209). Up to 500 rows it is written during the request and answered `done` with a presigned download link (an hour); above, it is a job (see `orders-export-queued.md`). Needs `orders.view` and `orders.view-all` on the store. The delivery sheet has what a courier needs, the accounting sheet money only, with no buyer name, phone or address.

### Delivery sheet, CSV, the To confirm tab: written at once

```http
POST http://127.0.0.1:23100/orders/export
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "storeId": "254968353691541504",
  "scope": "all",
  "template": "delivery-sheet",
  "format": "csv",
  "query": {
    "tab": "to-confirm"
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2a9-HwLslz+yyxRygYv1XLLYQLa2988"
date: Sat, 05 Dec 2026 13:54:47 GMT

{
  "id": "254968751370276864",
  "status": "done",
  "format": "csv",
  "rowCount": 12,
  "downloadUrl": "http://127.0.0.1:23900/cod-private/exports/b/254968353460854784/s/254968353691541504/exports/254968751370276864/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261205T135447Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22orders-254968353691541504-2026-12-05.csv%22&response-content-type=text%2Fcsv&x-id=GetObject",
  "errorCode": null
}
```

### The download link: the file's first lines (phones in the national form couriers dial)

```http
GET http://127.0.0.1:23900/cod-private/exports/b/254968353460854784/s/254968353691541504/exports/254968751370276864/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261205T135447Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22orders-254968353691541504-2026-12-05.csv%22&response-content-type=text%2Fcsv&x-id=GetObject

HTTP/1.1 200 OK
etag: "94ae4dcc6f1ceded0183ebc3d6678657"
content-type: text/csv
content-disposition: attachment; filename="orders-254968353691541504-2026-12-05.csv"

Order number,Customer,Phone,Wilaya,Commune,Address,Delivery,Total
#00000033,Nabil Rezig,0718400918,Constantine,Constantine,Cite des Annassers bloc 4,home,4000
#00000032,Chaima Yahiaoui,0615682637,Oran,Oran,Cite des Annassers bloc 4,home,3650
#00000031,Zakaria Mokrani,0512964356,Alger,Alger Centre,Cite des Annassers bloc 4,home,3700
```

### The export's status

```http
GET http://127.0.0.1:23100/orders/exports/254968751370276864
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2a9-HwLslz+yyxRygYv1XLLYQLa2988"
date: Sat, 05 Dec 2026 13:54:47 GMT

{
  "id": "254968751370276864",
  "status": "done",
  "format": "csv",
  "rowCount": 12,
  "downloadUrl": "http://127.0.0.1:23900/cod-private/exports/b/254968353460854784/s/254968353691541504/exports/254968751370276864/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261205T135447Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22orders-254968353691541504-2026-12-05.csv%22&response-content-type=text%2Fcsv&x-id=GetObject",
  "errorCode": null
}
```

### Accounting sheet, Excel, this page only (five rows)

```http
POST http://127.0.0.1:23100/orders/export
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "storeId": "254968353691541504",
  "scope": "page",
  "template": "accounting",
  "format": "xlsx",
  "query": {
    "tab": "all",
    "limit": 5,
    "ids": [
      "254968688497659904",
      "254968684005560320",
      "254968680289406976",
      "254968676074131456",
      "254968671993073664"
    ]
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2e3-CgaiT4HOdp2UbeeuJNsL+HpxYpo"
date: Sat, 05 Dec 2026 13:54:48 GMT

{
  "id": "254968753815556096",
  "status": "done",
  "format": "xlsx",
  "rowCount": 5,
  "downloadUrl": "http://127.0.0.1:23900/cod-private/exports/b/254968353460854784/s/254968353691541504/exports/254968753815556096/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261205T135448Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22orders-254968353691541504-2026-12-05.xlsx%22&response-content-type=application%2Fvnd.openxmlformats-officedocument.spreadsheetml.sheet&x-id=GetObject",
  "errorCode": null
}
```

### The download link: the Excel file

```http
GET http://127.0.0.1:23900/cod-private/exports/b/254968353460854784/s/254968353691541504/exports/254968753815556096/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261205T135448Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22orders-254968353691541504-2026-12-05.xlsx%22&response-content-type=application%2Fvnd.openxmlformats-officedocument.spreadsheetml.sheet&x-id=GetObject

HTTP/1.1 200 OK
etag: "684d63519fc8c3d8c878a6aaf56ec15f"
content-type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
content-disposition: attachment; filename="orders-254968353691541504-2026-12-05.xlsx"

<xlsx, 6304 bytes>
```

### A body off the contract (unknown template): 400

```http
POST http://127.0.0.1:23100/orders/export
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "storeId": "254968353691541504",
  "scope": "all",
  "template": "all-the-things",
  "format": "csv"
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"7a-b3Vd0mJCCp7Atys4Kp6weB4zPO0"
date: Sat, 05 Dec 2026 13:54:48 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders/export"
}
```

