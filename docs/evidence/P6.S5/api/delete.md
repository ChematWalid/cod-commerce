# DELETE /simulations/:id

Deletes a study for good.

### A member without the permission: 403

```http
DELETE http://127.0.0.1:23100/simulations/<STUDY_COPY>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"89-uMUFX+bV8ffOVAnJ6Wv3RPKPgy4"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T01:53:10.958Z",
  "path": "/simulations/<STUDY_COPY>"
}
```

### Deleted: 204

```http
DELETE http://127.0.0.1:23100/simulations/<STUDY_COPY>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 204 No Content
date: Mon, 28 Dec 2026 01:53:10 GMT
```

### Deleted: 204

```http
DELETE http://127.0.0.1:23100/simulations/<STUDY>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 204 No Content
date: Mon, 28 Dec 2026 01:53:11 GMT
```

### Already gone: 404

```http
DELETE http://127.0.0.1:23100/simulations/<STUDY>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"30-LASagxSADAvkQo3ZxML+hpCh4yE"
date: Mon, 28 Dec 2026 01:53:11 GMT

{
  "statusCode": 404,
  "code": "simulation.not-found"
}
```

