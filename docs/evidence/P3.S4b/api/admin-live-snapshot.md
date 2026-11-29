# Admin API liveSnapshot

The live visitor count (D3479): devices seen by a page view or a beacon within the last 60 s (a sorted set per store in Valkey, D3476), gated by `orders.view`. The stores are resolved through the active business's store lookup before any Valkey read, so a foreign or unknown store is `FORBIDDEN`; without a `storeId` it sums every store the caller may view. Read within a minute of the calls above.

### The Arabic store: the two devices of the page view and the beacons

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String) { liveSnapshot(storeId: $storeId) { visitors } }",
  "variables": {
    "storeId": "<STORE_DEMO>"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"29-/s8mVmpn0g0r3zbZVt+N9wk5MdE"
date: Sun, 29 Nov 2026 11:25:21 GMT

{
  "data": {
    "liveSnapshot": {
      "visitors": 2
    }
  }
}
```

### Without a store: every store the owner may view (the English store has no visitor)

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String) { liveSnapshot(storeId: $storeId) { visitors } }",
  "variables": {}
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"29-/s8mVmpn0g0r3zbZVt+N9wk5MdE"
date: Sun, 29 Nov 2026 11:25:21 GMT

{
  "data": {
    "liveSnapshot": {
      "visitors": 2
    }
  }
}
```

### The Arabic store's owner naming the other business's store: FORBIDDEN, before any Valkey read

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String) { liveSnapshot(storeId: $storeId) { visitors } }",
  "variables": {
    "storeId": "<STORE_SECOND>"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"be-9mnB+meo7kWMrBgTYac7pxGzE7I"
date: Sun, 29 Nov 2026 11:25:21 GMT

{
  "errors": [
    {
      "message": "You are not currently authorized to perform this action",
      "locations": [
        {
          "line": 1,
          "column": 28
        }
      ],
      "path": [
        "liveSnapshot"
      ],
      "extensions": {
        "code": "FORBIDDEN"
      }
    }
  ],
  "data": null
}
```

### The other business's owner on their own store: none of the Arabic store's visitors

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_SECOND>

{
  "query": "query ($storeId: String) { liveSnapshot(storeId: $storeId) { visitors } }",
  "variables": {
    "storeId": "<STORE_SECOND>"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"29-4mSLXDX8ZYhSBifaimVLWoP/SaI"
date: Sun, 29 Nov 2026 11:25:21 GMT

{
  "data": {
    "liveSnapshot": {
      "visitors": 0
    }
  }
}
```

