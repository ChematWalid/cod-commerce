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
etag: W/"278-bwUtEL68euRO3qneA9KNok4yjfo"
date: Tue, 29 Dec 2026 05:13:52 GMT

{
  "importId": "263534967710023680",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/263534967710023680/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261229T051352Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "66"
  },
  "expiresAt": "2026-12-29T05:23:52.551Z"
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
etag: W/"278-oEWf7n92UXlkOVDhBrvtXTwCLBo"
date: Tue, 29 Dec 2026 05:13:53 GMT

{
  "importId": "263534969874284544",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/263534969874284544/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261229T051353Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "52"
  },
  "expiresAt": "2026-12-29T05:23:53.063Z"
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
etag: W/"278-fVIL6hb/0mZ1IMt3VKoHpgr354Q"
date: Tue, 29 Dec 2026 05:13:53 GMT

{
  "importId": "263534971698806784",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/263534971698806784/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261229T051353Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "52"
  },
  "expiresAt": "2026-12-29T05:23:53.497Z"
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
etag: W/"7c-cSO6siF+KK78SEGXr/PG7c9Sfpw"
date: Tue, 29 Dec 2026 05:13:55 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T05:13:55.284Z",
  "path": "/inventory/imports"
}
```

