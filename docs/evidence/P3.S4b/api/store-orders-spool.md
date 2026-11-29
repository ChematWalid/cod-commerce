# POST /store/orders while Postgres is away (the intake spool)

When Postgres goes away after the store guard passed, the intake checks the quote token with the signer alone, appends the submit to the Valkey stream `{APP_ENV}:intake:spool` and answers 202 `{ status: 'received' }` (D3424, D3485); the flag `intake.spool.enabled` is on (D3489). The replay task (every 30 s, only while `/readyz` is green) places each entry through the same intake once Postgres is back, verifying at the time it was received, and deletes it only after its order committed (D3488). Here Postgres "goes away" through a trigger on this throwaway database that fails every `cod_order` insert with SQLSTATE 57P01, the error an operator shutdown sends (see the script's header); a full stop fails the store guard first and answers an empty 503 (D3490), shown last.

### A signed submit while every cod_order insert fails with 57P01: 202, received

```http
POST http://127.0.0.1:23100/store/orders
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>
x-client-ip: 192.0.2.61

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000041",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "orderClient": {
    "name": "Test Buyer",
    "phone": "0555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ]
}

HTTP/1.1 202 Accepted
cache-control: private, no-store
content-type: application/json; charset=utf-8
etag: W/"15-8LGJTXGiOsXYZcbGaLgStcJoCp0"
date: Sun, 29 Nov 2026 11:25:54 GMT

{
  "status": "received"
}
```

### The same through the storefront relay, with a Turnstile token the stub passes: the relay passes the 202 on

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.62

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000042",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Test Buyer",
    "phone": "0555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ]
}

HTTP/1.1 202 Accepted
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sun, 29 Nov 2026 11:25:55 GMT

{
  "status": "received"
}
```

### The spool stream after the two submits (its entries hold the draft and the screening, never shown here)

```console
$ valkey-cli XLEN development:intake:spool
2
```

### After the received screens (one submit per store and viewport): 6 entries; the replay keeps failing on the trigger and keeps them

```console
$ valkey-cli XLEN development:intake:spool
6
```

### The intake_spool_length gauge (D3491) as the worker exported it over OTLP and the collector's debug exporter printed it

Not captured: the collector printed no `intake_spool_length` of 6 within 240s. The gauge is covered by `plugins/platform-metrics/tests/unit/platform-gauges.service.test.ts`.

### Postgres back (the trigger removed): the replay drained the spool within 21s

```console
$ valkey-cli XLEN development:intake:spool
0
```

### codOrders of the Arabic store, newest first: the 4 spooled submits, each placed once by the replay with its number (the store went from 3 to 7 orders; the English store got its 2)

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: <CHANNEL_DEMO>

{
  "query": "query ($storeId: String, $first: Int) { codOrders(storeId: $storeId, first: $first) { items { orderNumber status storeId channel phoneE164 total signals } nextCursor } }",
  "variables": {
    "storeId": "<STORE_DEMO>",
    "first": 4
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"2f8-NeSzxLt5ADGS5eT75WPA7OMrMoQ"
date: Sun, 29 Nov 2026 11:31:09 GMT

{
  "data": {
    "codOrders": {
      "items": [
        {
          "orderNumber": "#00000009",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "channel": "storefront",
          "phoneE164": "+213555123456",
          "total": 3700,
          "signals": []
        },
        {
          "orderNumber": "#00000008",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "channel": "storefront",
          "phoneE164": "+213555123456",
          "total": 3700,
          "signals": []
        },
        {
          "orderNumber": "#00000007",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "channel": "storefront",
          "phoneE164": "+213555123456",
          "total": 3700,
          "signals": []
        },
        {
          "orderNumber": "#00000006",
          "status": "Pending",
          "storeId": "<STORE_DEMO>",
          "channel": "storefront",
          "phoneE164": "+213555123456",
          "total": 3700,
          "signals": [
            "TURNSTILE_MISSING"
          ]
        }
      ],
      "nextCursor": "WyIyMDI2LTExLTI5VDExOjI1OjU0LjA2OTAwMFoiLCIyNTI3NTgyNDE4MjQ0NzMwODgiXQ"
    }
  }
}
```

### The gauge after the replay: 0

Not captured: the collector printed no `intake_spool_length` of 0 within 240s. The gauge is covered by `plugins/platform-metrics/tests/unit/platform-gauges.service.test.ts`.

### A signed submit while the api cannot reach Postgres at all (pgbouncer stopped): the store guard cannot read the store, an empty 503 (D3490); the storefront's form keeps the buyer's data

```http
POST http://127.0.0.1:23100/store/orders
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-store-id: <STORE_DEMO>
x-client-ip: 192.0.2.63

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000043",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "orderClient": {
    "name": "Test Buyer",
    "phone": "0555123456",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "35",
      "quantity": 1
    }
  ]
}

HTTP/1.1 503 Service Unavailable
cache-control: private, no-store
date: Sun, 29 Nov 2026 11:35:34 GMT
```

