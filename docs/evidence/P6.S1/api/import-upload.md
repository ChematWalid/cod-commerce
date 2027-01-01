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
etag: W/"278-fGMbg9JVAydqFM5QyT+Cq5y2wog"
date: Fri, 01 Jan 2027 12:46:35 GMT

{
  "importId": "264736059173113856",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/264736059173113856/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20270101T124635Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "66"
  },
  "expiresAt": "2027-01-01T12:56:35.070Z"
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
etag: W/"278-sdxXLhEn7Fg4oDC8mGKlGqi81Us"
date: Fri, 01 Jan 2027 12:46:35 GMT

{
  "importId": "264736060901167104",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/264736060901167104/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20270101T124635Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "52"
  },
  "expiresAt": "2027-01-01T12:56:35.479Z"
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
etag: W/"278-Nr9m9PbTaX8yqUNd6nVSzmG42YY"
date: Fri, 01 Jan 2027 12:46:35 GMT

{
  "importId": "264736062327230464",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/264736062327230464/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20270101T124635Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "52"
  },
  "expiresAt": "2027-01-01T12:56:35.818Z"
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
etag: W/"7c-2fXof1SHKyTqZuwESbZEfS90Quw"
date: Fri, 01 Jan 2027 12:46:37 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-01T12:46:37.242Z",
  "path": "/inventory/imports"
}
```

