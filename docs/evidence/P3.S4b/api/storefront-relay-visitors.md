# POST /api/store/visitors/track and /api/store/live/beacon (the storefront relay)

The store pages' beacon island sends one page view (`track`) per path and a `beacon` every 30 s while the page is visible (D3480); the relay signs them for the `Host`'s store and passes only the api's empty 204 (D3481). Nothing is written to Postgres on the request: the hit goes to the Valkey buffer (D3476) and the live set. Limits answer 429 with `Retry-After`: `storefront-beacon-device` is 6 beacons a minute per store and device, `storefront-track-device` 30 page views (D3477).

### A page view: 204, empty

```http
POST http://127.0.0.1:23001/api/store/visitors/track
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.51

{
  "deviceId": "00000000-0000-4000-8000-000000000031",
  "path": "/product/linen-shirt",
  "referrer": "https://social.example.test/"
}

HTTP/1.1 204 No Content
cache-control: private, no-store
date: Sun, 29 Nov 2026 11:25:20 GMT
```

### A beacon of another device: 204, empty

```http
POST http://127.0.0.1:23001/api/store/live/beacon
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.51

{
  "deviceId": "00000000-0000-4000-8000-000000000032",
  "path": "/"
}

HTTP/1.1 204 No Content
cache-control: private, no-store
date: Sun, 29 Nov 2026 11:25:20 GMT
```

### Beacon 7 of that device within a minute (the first 6 answered 204): 429 with Retry-After

```http
POST http://127.0.0.1:23001/api/store/live/beacon
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.51

{
  "deviceId": "00000000-0000-4000-8000-000000000032",
  "path": "/"
}

HTTP/1.1 429 Too Many Requests
cache-control: private, no-store
retry-after: 10
date: Sun, 29 Nov 2026 11:25:21 GMT
```

### A page view without its path: 400 with a code only

```http
POST http://127.0.0.1:23001/api/store/visitors/track
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.51

{
  "deviceId": "00000000-0000-4000-8000-000000000033"
}

HTTP/1.1 400 Bad Request
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sun, 29 Nov 2026 11:25:21 GMT

{
  "code": "visitor.invalid-body"
}
```

