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
    "261856710652596224"
  ]
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"4a-L4if26os8AMht+Eo0+RtOs+sqQg"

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
etag: W/"29c-xSHKz0czY4425NaDGulUhH6r9P0"

{
  "id": "<LABEL_JOB>",
  "status": "done",
  "file": {
    "url": "http://127.0.0.1:23900/cod-private/documents/b/<BUSINESS_DEMO>/labels/<LABEL_JOB>/file?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Content-Sha256=UNSIGNED-PAYLOAD&X-Amz-Credential=[REDACTED]&X-Amz-Date=20261224T140523Z&X-Amz-Expires=3600&X-Amz-Signature=[REDACTED]&X-Amz-SignedHeaders=host&response-content-disposition=attachment%3B%20filename%3D%22labels-<LABEL_JOB>.pdf%22&response-content-type=application%2Fpdf&x-id=GetObject",
    "expiresAt": "2026-12-24T15:05:23.771Z"
  },
  "errorCode": null
}
```

