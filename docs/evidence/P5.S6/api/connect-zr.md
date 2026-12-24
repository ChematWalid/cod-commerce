# POST /delivery/carriers (ZR Express)

Connects an account after one small signed read at the carrier. No answer holds a credential, only its last four characters at most.

### The carrier accepts the sign-in: 201, prices pending

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "zr-express",
  "name": "ZR Alger",
  "autoValidate": true,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "tenantId": "[REDACTED]",
    "apiKey": "[REDACTED]",
    "webhookSecret": "[REDACTED]"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"28d-NCiLjBJZpCZopAjV3VrvSCCKdm8"

{
  "id": "<ACCOUNT_ZR>",
  "system": "zr-express",
  "name": "ZR Alger",
  "status": "active",
  "credentialsUnchecked": false,
  "priceSync": {
    "syncedAt": null,
    "problem": null,
    "pending": true
  },
  "autoValidate": true,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "overweightAllowanceKg": null,
  "overweightRate": null,
  "volumetricAllowance": null,
  "refundRates": {
    "home": null,
    "desk": null
  },
  "assignee": null,
  "config": {},
  "credentials": {
    "tenantId": {
      "isSet": true,
      "last4": null
    },
    "apiKey": {
      "isSet": true,
      "last4": "-key"
    },
    "webhookSecret": {
      "isSet": true,
      "last4": "LXM2"
    }
  },
  "webhookKey": "<WEBHOOK_KEY_ZR>",
  "createdAt": "2026-12-24T13:27:22.981Z",
  "updatedAt": "2026-12-24T13:27:22.981Z"
}
```

### The carrier refuses it: 422, nothing saved

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "zr-express",
  "name": "Wrong key",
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
etag: W/"a2-R6z+8B4VKx32IGUi4YHsjA8mfEs"

{
  "statusCode": 422,
  "code": "carriers.auth-failed",
  "message": "The delivery company refused these credentials. Check them and try again.",
  "path": "/delivery/carriers"
}
```

### The carrier does not answer: saved, and marked as not checked

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "zr-express",
  "name": "ZR Oran",
  "autoValidate": true,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "tenantId": "[REDACTED]",
    "apiKey": "[REDACTED]",
    "webhookSecret": "[REDACTED]"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"28d-biYkLYuR5yaaxH5zIFvwC2KnZGM"

{
  "id": "<ACCOUNT_DOWN>",
  "system": "zr-express",
  "name": "ZR Oran",
  "status": "active",
  "credentialsUnchecked": true,
  "priceSync": {
    "syncedAt": null,
    "problem": null,
    "pending": true
  },
  "autoValidate": true,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "overweightAllowanceKg": null,
  "overweightRate": null,
  "volumetricAllowance": null,
  "refundRates": {
    "home": null,
    "desk": null
  },
  "assignee": null,
  "config": {},
  "credentials": {
    "tenantId": {
      "isSet": true,
      "last4": "down"
    },
    "apiKey": {
      "isSet": true,
      "last4": "-key"
    },
    "webhookSecret": {
      "isSet": true,
      "last4": "LXM2"
    }
  },
  "webhookKey": "<WEBHOOK_KEY_DOWN>",
  "createdAt": "2026-12-24T13:27:23.226Z",
  "updatedAt": "2026-12-24T13:27:23.226Z"
}
```

### That account removed again: 204

```http
DELETE http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_DOWN>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 204 No Content

```

