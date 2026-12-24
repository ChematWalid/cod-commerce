# The platform flag `experimental-carriers.enabled`

Yalidine is built from unconfirmed sources, so it connects only behind this flag, seeded off. The server enforces it; here staff open it for one business.

### Flag off: the system is not available, 422

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "yalidine",
  "name": "Too early",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiId": "evidence-ok",
    "apiToken": "[REDACTED]",
    "departureWilaya": "16"
  }
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"8b-l4360XFkMh8TWBtGXa+B8ZHY4SE"

{
  "statusCode": 422,
  "code": "carriers.system-unavailable",
  "message": "This delivery company is not available yet.",
  "path": "/delivery/carriers"
}
```

### Platform staff open it for the demo business

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: (none)

{
  "query": "mutation ($input: FeatureFlagOverrideInput!) { setFeatureFlagOverride(input: $input) { key defaultEnabled overrides { scope scopeId enabled } } }",
  "variables": {
    "input": {
      "key": "experimental-carriers.enabled",
      "scope": "BUSINESS",
      "scopeId": "<BUSINESS_DEMO>",
      "enabled": true
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"b4-ODLzueeqkQEDWz+NCX2BLPEz/kk"
date: Thu, 24 Dec 2026 03:48:10 GMT

{
  "data": {
    "setFeatureFlagOverride": {
      "key": "experimental-carriers.enabled",
      "defaultEnabled": false,
      "overrides": [
        {
          "scope": "BUSINESS",
          "scopeId": "<BUSINESS_DEMO>",
          "enabled": true
        }
      ]
    }
  }
}
```

### The other business is still refused: 422

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "yalidine",
  "name": "Too early",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiId": "evidence-ok",
    "apiToken": "[REDACTED]",
    "departureWilaya": "16"
  }
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"8b-l4360XFkMh8TWBtGXa+B8ZHY4SE"

{
  "statusCode": 422,
  "code": "carriers.system-unavailable",
  "message": "This delivery company is not available yet.",
  "path": "/delivery/carriers"
}
```

