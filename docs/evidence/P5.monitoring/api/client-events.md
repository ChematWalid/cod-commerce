# POST /store/client-events

A buyer’s browser reports a failed checkout step (#554), relayed and signed by the storefront.

### A known event

```http
POST http://127.0.0.1:23100/store/client-events
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: 261352202646331392

{
  "event": "order_failed"
}

HTTP/1.1 204 No Content
date: Wed, 23 Dec 2026 04:41:59 GMT
```

### Any other field is refused

```http
POST http://127.0.0.1:23100/store/client-events
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: 261352202646331392

{
  "event": "order_failed",
  "phone": "0555000000"
}

HTTP/1.1 400 Bad Request
date: Wed, 23 Dec 2026 04:41:59 GMT
```

### An unsigned call

```http
POST http://127.0.0.1:23100/store/client-events
Content-Type: application/json

{
  "event": "order_failed"
}

HTTP/1.1 404 Not Found
date: Wed, 23 Dec 2026 04:41:59 GMT
```

