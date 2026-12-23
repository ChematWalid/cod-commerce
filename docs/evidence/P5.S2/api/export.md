# POST /orders/tracking/export

The deliveries spreadsheet over the order export job (`tracking.view-all` and `orders.view-all`).

### Start

```http
POST http://127.0.0.1:23100/orders/tracking/export
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "storeId": "<STORE_DEMO>",
  "scope": "all",
  "template": "deliveries",
  "format": "xlsx",
  "query": {
    "view": "all"
  }
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2e8-DoHhWS4QRsvzU5AW8bZjhfTYDK8"

{
  "id": "<EXPORT_JOB>",
  "status": "done",
  "format": "xlsx",
  "rowCount": 13,
  "downloadUrl": "http://127.0.0.1:23900/cod-private/exports/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/exports/<EXPORT_JOB>/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261223T065339Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22deliveries-<STORE_DEMO>-2026-12-23.xlsx%22&response-content-type=application%2Fvnd.openxmlformats-officedocument.spreadsheetml.sheet&x-id=GetObject",
  "errorCode": null
}
```

### Done: GET /orders/exports/:id

```http
GET http://127.0.0.1:23100/orders/exports/<EXPORT_JOB>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2e8-JaQwnYODf+ScG4qbiebCoWnJMEw"

{
  "id": "<EXPORT_JOB>",
  "status": "done",
  "format": "xlsx",
  "rowCount": 13,
  "downloadUrl": "http://127.0.0.1:23900/cod-private/exports/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/exports/<EXPORT_JOB>/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261223T065340Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22deliveries-<STORE_DEMO>-2026-12-23.xlsx%22&response-content-type=application%2Fvnd.openxmlformats-officedocument.spreadsheetml.sheet&x-id=GetObject",
  "errorCode": null
}
```

### Another business cannot export this store: 403

```http
POST http://127.0.0.1:23100/orders/tracking/export
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "storeId": "<STORE_DEMO>",
  "scope": "all",
  "template": "deliveries",
  "format": "xlsx",
  "query": {
    "view": "all"
  }
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"6d-GWpRr64FbKyiQYiJJ8wJn0ZirbE"

{
  "statusCode": 403,
  "code": "order-ops.list-store-refused",
  "message": "You cannot see the orders of this store."
}
```

