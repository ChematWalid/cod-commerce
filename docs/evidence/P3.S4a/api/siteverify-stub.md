# The siteverify stub (TURNSTILE_SITEVERIFY_URL)

A local stand-in for Turnstile's siteverify (D3431), run in the stack's network: the api posts `secret` and `response` to it as it would to Cloudflare. Cloudflare's published test secret answers hostname `example.com` and no action, which the intake's check (the challenge page's host, `cod_submit`, the store as `cdata`) refuses, so the stub answers what a genuine token of the challenge page and the store would report, and, like the real one, refuses a token it has already checked (tokens are single-use). Secrets and tokens are not printed; the stub keeps their lengths only.

### A check of a token while the stub answers success: the challenge page's host, the flow and the store as cdata

```http
POST http://cod-evidence-siteverify:8787/siteverify
Content-Type: application/x-www-form-urlencoded

secret=[REDACTED]&response=[REDACTED]

HTTP/1.1 200 OK
content-type: application/json

{
  "success": true,
  "hostname": "challenge.localhost",
  "action": "cod_submit",
  "cdata": "<STORE_DEMO>",
  "error-codes": []
}
```

### The same token again: refused, as the real one refuses a spent token

```http
POST http://cod-evidence-siteverify:8787/siteverify
Content-Type: application/x-www-form-urlencoded

secret=[REDACTED]&response=[REDACTED]

HTTP/1.1 200 OK
content-type: application/json

{
  "success": false,
  "error-codes": [
    "timeout-or-duplicate"
  ]
}
```

### A check of another token while the stub answers a refusal

```http
POST http://cod-evidence-siteverify:8787/siteverify
Content-Type: application/x-www-form-urlencoded

secret=[REDACTED]&response=[REDACTED]

HTTP/1.1 200 OK
content-type: application/json

{
  "success": false,
  "error-codes": [
    "invalid-input-response"
  ]
}
```

### What the stub recorded: the api's two checks of the relayed drafts (the first two lines, with the length of our test secret), then the three calls above. Lengths only, never the values

```http
GET http://cod-evidence-siteverify:8787/__seen

HTTP/1.1 200 OK
content-type: application/json

[
  {
    "duplicate": false,
    "tokenLength": 21,
    "secretLength": 35
  },
  {
    "duplicate": false,
    "tokenLength": 21,
    "secretLength": 35
  },
  {
    "duplicate": false,
    "tokenLength": 18,
    "secretLength": 35
  },
  {
    "duplicate": true,
    "tokenLength": 18,
    "secretLength": 35
  },
  {
    "duplicate": false,
    "tokenLength": 18,
    "secretLength": 35
  }
]
```

