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
etag: W/"278-6Wl8w3xeibcPwUokTb1qBVDft7g"
date: Sat, 02 Jan 2027 06:36:39 GMT

{
  "importId": "265005352154566656",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/265005352154566656/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20270102T063639Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "66"
  },
  "expiresAt": "2027-01-02T06:46:39.520Z"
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
etag: W/"278-1jE4t/oJUS7Z6rqjA1J0iouQMPA"
date: Sat, 02 Jan 2027 06:36:39 GMT

{
  "importId": "265005354021031936",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/265005354021031936/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20270102T063639Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "52"
  },
  "expiresAt": "2027-01-02T06:46:39.962Z"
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
etag: W/"278-+jbLPq+oRMqYUVMDUb/Yx0/ky+g"
date: Sat, 02 Jan 2027 06:36:40 GMT

{
  "importId": "265005355572924416",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/265005355572924416/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20270102T063640Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "52"
  },
  "expiresAt": "2027-01-02T06:46:40.332Z"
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
etag: W/"7c-XMZUZswqadN6v/EfzYRo4RWl/cs"
date: Sat, 02 Jan 2027 06:36:41 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T06:36:41.793Z",
  "path": "/inventory/imports"
}
```

### A sheet that counts a product of an unconfirmed parcel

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
etag: W/"278-M+9XJ+xaPQ3GJvvpZ4NnG67cf5Y"
date: Sat, 02 Jan 2027 06:53:58 GMT

{
  "importId": "265009710640402432",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/265009710640402432/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20270102T065358Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "52"
  },
  "expiresAt": "2027-01-02T07:03:58.660Z"
}
```

