# GET /simulations/defaults

What a new study starts with: the default fees and the business's newest USD rate.

### After a saved study

```http
GET http://127.0.0.1:23100/simulations/defaults
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2a-vzdGp5pCt4B5Cf0Ld5bXfDaZTIk"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "returnFee": 200,
  "codFee": 0,
  "usdRate": 250
}
```

### Another business starts without a rate

```http
GET http://127.0.0.1:23100/simulations/defaults
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2b-wdhwCR6Cqe2/gUCFix8/l9XOcyA"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "returnFee": 200,
  "codFee": 0,
  "usdRate": null
}
```

