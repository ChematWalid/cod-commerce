# The platform flag `experimental-carriers.enabled`

No real account has confirmed these three carriers, so they connect only behind this flag, seeded off. The server enforces it; here staff open it for one business.

### Flag off, ZR Express: 422

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "zr-express",
  "name": "Too early",
  "autoValidate": true,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "tenantId": "[REDACTED]",
    "apiKey": "[REDACTED]",
    "webhookSecret": "[REDACTED]"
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

### Flag off, Maystro: 422

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "maystro",
  "name": "Too early",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiToken": "[REDACTED]",
    "storeId": "11111111-1111-4111-8111-111111111111"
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

### Flag off, NOEST: 422

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "noest",
  "name": "Too early",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "userGuid": "[REDACTED]",
    "apiToken": "[REDACTED]"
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
etag: W/"b4-5gukhD362yqDWnKceWPSNrSV0UM"
date: Thu, 24 Dec 2026 13:27:22 GMT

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

### The other business is still refused, ZR Express: 422

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "zr-express",
  "name": "Too early",
  "autoValidate": true,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "tenantId": "[REDACTED]",
    "apiKey": "[REDACTED]",
    "webhookSecret": "[REDACTED]"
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

### The other business is still refused, Maystro: 422

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "maystro",
  "name": "Too early",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiToken": "[REDACTED]",
    "storeId": "11111111-1111-4111-8111-111111111111"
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

### The other business is still refused, NOEST: 422

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "noest",
  "name": "Too early",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "userGuid": "[REDACTED]",
    "apiToken": "[REDACTED]"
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

