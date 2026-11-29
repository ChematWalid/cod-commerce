# Shop API throttles (#149)

The Shop API is reachable only signed (ADR 0008); a signed call names its buyer's address in `x-client-ip`, which the limits key by (D3302). The Shop customer branches spend the same buckets as the Admin side (D3421, D3460): `resetPassword`, `verifyCustomerAccount` and `updateCustomerEmailAddress` spend `token-redeem-ip` (60 a minute per address), and the Shop `login` runs the throttled password check (`login-pair`: 10 failures a minute per account and address, then a lockout). A refusal is a GraphQL error `RATE_LIMITED` with `retryAfterSeconds` and a `Retry-After` header. The token and the addresses are synthetic; the account does not exist (every limit answers the same for an unknown email, so the answers do not reveal which accounts exist).

### resetPassword with a token nobody holds: the stock refusal, not limited

```http
POST http://127.0.0.1:23100/shop-api
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-client-ip: 192.0.2.31

{
  "query": "mutation ($t: String!, $password: String!) { resetPassword(token: $t, password: $password) { __typename ... on ErrorResult { errorCode } } }",
  "variables": {
    "t": "EVIDENCE-RESET-TOKEN-0000",
    "password": "[REDACTED]"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"7c-IX+2whnZiU43/HY4AzJDQMKnhho"
date: Sun, 29 Nov 2026 11:25:10 GMT

{
  "data": {
    "resetPassword": {
      "__typename": "PasswordResetTokenInvalidError",
      "errorCode": "PASSWORD_RESET_TOKEN_INVALID_ERROR"
    }
  }
}
```

### Call 62 of resetPassword from one address within a minute (the first 61, the one above included, were answered): RATE_LIMITED with Retry-After

```http
POST http://127.0.0.1:23100/shop-api
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-client-ip: 192.0.2.31

{
  "query": "mutation ($t: String!, $password: String!) { resetPassword(token: $t, password: $password) { __typename ... on ErrorResult { errorCode } } }",
  "variables": {
    "t": "EVIDENCE-RESET-TOKEN-0000",
    "password": "[REDACTED]"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
date: Sun, 29 Nov 2026 11:25:11 GMT
etag: W/"c4-4CcZJm9/r2MM7TjV7RW8tjF1/kQ"
retry-after: 1

{
  "errors": [
    {
      "message": "Too many requests. Try again later.",
      "locations": [
        {
          "line": 1,
          "column": 46
        }
      ],
      "path": [
        "resetPassword"
      ],
      "extensions": {
        "code": "RATE_LIMITED",
        "retryAfterSeconds": 1
      }
    }
  ],
  "data": null
}
```

### The same call from another address at once: answered (the bucket is the address's)

```http
POST http://127.0.0.1:23100/shop-api
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-client-ip: 192.0.2.32

{
  "query": "mutation ($t: String!, $password: String!) { resetPassword(token: $t, password: $password) { __typename ... on ErrorResult { errorCode } } }",
  "variables": {
    "t": "EVIDENCE-RESET-TOKEN-0000",
    "password": "[REDACTED]"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"7c-IX+2whnZiU43/HY4AzJDQMKnhho"
date: Sun, 29 Nov 2026 11:25:11 GMT

{
  "data": {
    "resetPassword": {
      "__typename": "PasswordResetTokenInvalidError",
      "errorCode": "PASSWORD_RESET_TOKEN_INVALID_ERROR"
    }
  }
}
```

### A Shop login with a wrong password: INVALID_CREDENTIALS_ERROR (call 1 of 10 from one address)

```http
POST http://127.0.0.1:23100/shop-api
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-client-ip: 192.0.2.31

{
  "query": "mutation ($u: String!, $password: String!) { login(username: $u, password: $password) { __typename ... on CurrentUser { identifier } ... on ErrorResult { errorCode } } }",
  "variables": {
    "u": "shop-buyer@shop.example.test",
    "password": "[REDACTED]"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"64-p+Ba6wEkaQDwMKSKmb5br841KTQ"
date: Sun, 29 Nov 2026 11:25:12 GMT

{
  "data": {
    "login": {
      "__typename": "InvalidCredentialsError",
      "errorCode": "INVALID_CREDENTIALS_ERROR"
    }
  }
}
```

### Login 11 of the same account from the same address: RATE_LIMITED with Retry-After, no session

```http
POST http://127.0.0.1:23100/shop-api
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-client-ip: 192.0.2.31

{
  "query": "mutation ($u: String!, $password: String!) { login(username: $u, password: $password) { __typename ... on CurrentUser { identifier } ... on ErrorResult { errorCode } } }",
  "variables": {
    "u": "shop-buyer@shop.example.test",
    "password": "[REDACTED]"
  }
}

HTTP/1.1 200 OK
retry-after: 60
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"d5-nzrmOsoCud7Jmv22RSSKmAHsqNg"
date: Sun, 29 Nov 2026 11:25:16 GMT

{
  "errors": [
    {
      "message": "Too many sign-in attempts. Please wait before trying again.",
      "locations": [
        {
          "line": 1,
          "column": 46
        }
      ],
      "path": [
        "login"
      ],
      "extensions": {
        "code": "RATE_LIMITED",
        "retryAfterSeconds": 60
      }
    }
  ],
  "data": null
}
```

### Another account from the same address at once: checked as usual (the lockout is per account and address)

```http
POST http://127.0.0.1:23100/shop-api
Content-Type: application/json
x-internal-kid: k1
x-internal-ts: <unix seconds>
x-internal-sig: [REDACTED]
x-client-ip: 192.0.2.31

{
  "query": "mutation ($u: String!, $password: String!) { login(username: $u, password: $password) { __typename ... on CurrentUser { identifier } ... on ErrorResult { errorCode } } }",
  "variables": {
    "u": "other-buyer@shop.example.test",
    "password": "[REDACTED]"
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"64-p+Ba6wEkaQDwMKSKmb5br841KTQ"
date: Sun, 29 Nov 2026 11:25:16 GMT

{
  "data": {
    "login": {
      "__typename": "InvalidCredentialsError",
      "errorCode": "INVALID_CREDENTIALS_ERROR"
    }
  }
}
```

