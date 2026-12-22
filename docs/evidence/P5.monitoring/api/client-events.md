# POST /store/client-events

A buyer’s browser reports a failed checkout step (#554), relayed and signed by the storefront.

### A known event

```http
POST http://127.0.0.1:23100/store/client-events
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: 261255984951861248

{
  "event": "order_failed"
}

HTTP/1.1 204 No Content
date: Tue, 22 Dec 2026 22:19:27 GMT
```

### Any other field is refused

```http
POST http://127.0.0.1:23100/store/client-events
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: 261255984951861248

{
  "event": "order_failed",
  "phone": "0555000000"
}

HTTP/1.1 400 Bad Request
date: Tue, 22 Dec 2026 22:19:28 GMT
```

### An unsigned call

```http
POST http://127.0.0.1:23100/store/client-events
Content-Type: application/json

{
  "event": "order_failed"
}

HTTP/1.1 404 Not Found
date: Tue, 22 Dec 2026 22:19:28 GMT
```

