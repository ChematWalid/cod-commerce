# POST /inventory/imports

Where to PUT a stock sheet: a signed link into the private bucket. Every step needs `inventory.stock.import` and `inventory.stock.view`.

### A sheet with one good row and one formula

```http
POST http://127.0.0.1:23100/inventory/imports
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "format": "csv",
  "size": 66,
  "contentType": "text/csv"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"278-WXV0GjsncjjYHNo7SCr6yhYooNQ"
date: Tue, 29 Dec 2026 00:49:37 GMT

{
  "importId": "263468468609748992",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/263468468609748992/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261229T004937Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "66"
  },
  "expiresAt": "2026-12-29T00:59:37.932Z"
}
```

### A sheet whose stock moves before it is confirmed

```http
POST http://127.0.0.1:23100/inventory/imports
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "format": "csv",
  "size": 52,
  "contentType": "text/csv"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"278-l0dBxWMAUl4GOOVYYhAKfD2DpG4"
date: Tue, 29 Dec 2026 00:49:38 GMT

{
  "importId": "263468471193440256",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/263468471193440256/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261229T004938Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "52"
  },
  "expiresAt": "2026-12-29T00:59:38.542Z"
}
```

### A sheet another business and a member without prices then ask for

```http
POST http://127.0.0.1:23100/inventory/imports
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "format": "csv",
  "size": 52,
  "contentType": "text/csv"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"278-iPDedz8dceA+NVW+xnD1E5LAcZQ"
date: Tue, 29 Dec 2026 00:49:39 GMT

{
  "importId": "263468473395449856",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/263468473395449856/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261229T004939Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "52"
  },
  "expiresAt": "2026-12-29T00:59:39.066Z"
}
```

### Without inventory.stock.import: 403

```http
POST http://127.0.0.1:23100/inventory/imports
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "format": "csv",
  "size": 10,
  "contentType": "text/csv"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7c-o/xvWCsli7/+Mc0XABtueTH1ziU"
date: Tue, 29 Dec 2026 00:49:41 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T00:49:41.021Z",
  "path": "/inventory/imports"
}
```

