# POST /orders/labels and GET /orders/labels/:id (a carrier's own label)

The worker fetches the carrier's label and joins it into the job's one private PDF.

### Ask: 202, queued

```http
POST http://127.0.0.1:23100/orders/labels
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261830531522498560"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"4a-rTx2aiVsVngZ4JRBBHcf2W7OLyg"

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
etag: W/"29c-jtWT4yyVWxhvn/Zad3s/E5VWDwo"

{
  "id": "<LABEL_JOB>",
  "status": "done",
  "file": {
    "url": "http://127.0.0.1:23900/cod-private/documents/b/<BUSINESS_DEMO>/labels/<LABEL_JOB>/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261224T122108Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22labels-<LABEL_JOB>.pdf%22&response-content-type=application%2Fpdf&x-id=GetObject",
    "expiresAt": "2026-12-24T13:21:08.224Z"
  },
  "errorCode": null
}
```

