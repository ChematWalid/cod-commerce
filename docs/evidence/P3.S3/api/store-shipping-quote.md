# POST /store/shipping-quote

The delivery fee of a cart's products to a wilaya and commune, home or desk (D3301), for the store the signature names (`x-store-id`), never a body field. Prices come from the store's fee table; a place it does not deliver answers `resolved: false` with fees 0. Public, rate-limited per buyer IP (D3302), never cached.

### Algiers, home

```http
POST http://127.0.0.1:23100/store/shipping-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

{
  "provinceCode": "16",
  "stopdesk": false,
  "items": [
    {
      "productId": "21",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"a5-oWLymXEjakfWJ+RExNgG9yuhVsQ"
date: Sat, 28 Nov 2026 15:18:36 GMT

{
  "baseFee": 500,
  "overweightFee": 0,
  "totalFee": 500,
  "resolved": true,
  "speed": "standard",
  "offeredSpeeds": [
    "standard"
  ],
  "freeShipping": false,
  "waivedFee": 0,
  "source": "wilaya"
}
```

### Algiers, desk: a different fee

```http
POST http://127.0.0.1:23100/store/shipping-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

{
  "provinceCode": "16",
  "stopdesk": true,
  "items": [
    {
      "productId": "21",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"a5-Zmz7V7USTp1JJnm+egYKvv/BIKw"
date: Sat, 28 Nov 2026 15:18:36 GMT

{
  "baseFee": 400,
  "overweightFee": 0,
  "totalFee": 400,
  "resolved": true,
  "speed": "standard",
  "offeredSpeeds": [
    "standard"
  ],
  "freeShipping": false,
  "waivedFee": 0,
  "source": "wilaya"
}
```

### Algiers, a commune with a desk (townOns 1601), desk

```http
POST http://127.0.0.1:23100/store/shipping-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

{
  "provinceCode": "16",
  "townOns": "1601",
  "stopdesk": true,
  "items": [
    {
      "productId": "21",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"a5-Zmz7V7USTp1JJnm+egYKvv/BIKw"
date: Sat, 28 Nov 2026 15:18:36 GMT

{
  "baseFee": 400,
  "overweightFee": 0,
  "totalFee": 400,
  "resolved": true,
  "speed": "standard",
  "offeredSpeeds": [
    "standard"
  ],
  "freeShipping": false,
  "waivedFee": 0,
  "source": "wilaya"
}
```

### Wilaya 50, switched off in the store's fee table: unresolved, fee 0

```http
POST http://127.0.0.1:23100/store/shipping-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

{
  "provinceCode": "50",
  "stopdesk": false,
  "items": [
    {
      "productId": "21",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"8e-kQyPer2/Ph+4SVXAVYeRc/lribc"
date: Sat, 28 Nov 2026 15:18:37 GMT

{
  "baseFee": 0,
  "overweightFee": 0,
  "totalFee": 0,
  "resolved": false,
  "speed": null,
  "offeredSpeeds": [],
  "freeShipping": false,
  "waivedFee": 0,
  "source": null
}
```

### An unknown product id

```http
POST http://127.0.0.1:23100/store/shipping-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

{
  "provinceCode": "16",
  "stopdesk": false,
  "items": [
    {
      "productId": "999999",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"a5-oWLymXEjakfWJ+RExNgG9yuhVsQ"
date: Sat, 28 Nov 2026 15:18:37 GMT

{
  "baseFee": 500,
  "overweightFee": 0,
  "totalFee": 500,
  "resolved": true,
  "speed": "standard",
  "offeredSpeeds": [
    "standard"
  ],
  "freeShipping": false,
  "waivedFee": 0,
  "source": "wilaya"
}
```

### Another store's product id (the English store's): the same body as an unknown id

```http
POST http://127.0.0.1:23100/store/shipping-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

{
  "provinceCode": "16",
  "stopdesk": false,
  "items": [
    {
      "productId": "22",
      "quantity": 1
    }
  ]
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"a5-oWLymXEjakfWJ+RExNgG9yuhVsQ"
date: Sat, 28 Nov 2026 15:18:37 GMT

{
  "baseFee": 500,
  "overweightFee": 0,
  "totalFee": 500,
  "resolved": true,
  "speed": "standard",
  "offeredSpeeds": [
    "standard"
  ],
  "freeShipping": false,
  "waivedFee": 0,
  "source": "wilaya"
}
```

### A client `waive: true`: stripped, the fee stays

```http
POST http://127.0.0.1:23100/store/shipping-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

{
  "provinceCode": "16",
  "stopdesk": false,
  "items": [
    {
      "productId": "21",
      "quantity": 1
    }
  ],
  "waive": true
}

HTTP/1.1 200 OK
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"a5-oWLymXEjakfWJ+RExNgG9yuhVsQ"
date: Sat, 28 Nov 2026 15:18:37 GMT

{
  "baseFee": 500,
  "overweightFee": 0,
  "totalFee": 500,
  "resolved": true,
  "speed": "standard",
  "offeredSpeeds": [
    "standard"
  ],
  "freeShipping": false,
  "waivedFee": 0,
  "source": "wilaya"
}
```

### Malformed body: 400 with a code only

```http
POST http://127.0.0.1:23100/store/shipping-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>

{
  "provinceCode": "16",
  "stopdesk": "yes",
  "items": []
}

HTTP/1.1 400 Bad Request
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"22-iQpa7m41XP+OHzXJ7m7thjcGIV4"
date: Sat, 28 Nov 2026 15:18:38 GMT

{
  "code": "pricing.invalid-request"
}
```

### Unsigned: 404, as if the route did not exist

```http
POST http://127.0.0.1:23100/store/shipping-quote
Content-Type: application/json

{
  "provinceCode": "16",
  "stopdesk": false,
  "items": [
    {
      "productId": "21",
      "quantity": 1
    }
  ]
}

HTTP/1.1 404 Not Found
date: Sat, 28 Nov 2026 15:18:38 GMT
```

### Call 125 from one client IP within a minute (the first 124 answered 200): 429

```http
POST http://127.0.0.1:23100/store/shipping-quote
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>
x-client-ip: 192.0.2.77

{
  "provinceCode": "16",
  "stopdesk": false,
  "items": [
    {
      "productId": "21",
      "quantity": 1
    }
  ]
}

HTTP/1.1 429 Too Many Requests
content-type: application/json; charset=utf-8
date: Sat, 28 Nov 2026 15:18:40 GMT
etag: W/"77-Yl7GQbf+ukuR2C67zenhpx+0oO4"
retry-after: 1

{
  "statusCode": 429,
  "message": "Too many requests. Try again later.",
  "retryAfterSeconds": 1,
  "path": "/store/shipping-quote"
}
```

