# POST /inventory/imports

Where to PUT a stock sheet.

### A sheet with a location column

```http
POST http://127.0.0.1:23100/inventory/imports
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "format": "csv",
  "size": 58,
  "contentType": "text/csv"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"278-qHa5YRclTB728y4mMNzwAxtJUdU"
date: Sat, 02 Jan 2027 01:22:03 GMT

{
  "importId": "264926182116429824",
  "uploadUrl": "http://127.0.0.1:23900/cod-private/uploads/b/<BUSINESS_DEMO>/s/<STORE_DEMO>/stock/264926182116429824/source?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20270102T012203Z&X-Amz-Expires=600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=content-length%3Bcontent-type%3Bhost&x-id=PutObject",
  "method": "PUT",
  "headers": {
    "content-type": "text/csv",
    "content-length": "58"
  },
  "expiresAt": "2027-01-02T01:32:03.909Z"
}
```

