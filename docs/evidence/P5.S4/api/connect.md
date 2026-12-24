# POST /delivery/carriers (Yalidine)

Connects an account after one small signed read at the carrier. No answer holds a credential, only its last four characters.

### The carrier accepts the sign-in: 201, prices pending

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "yalidine",
  "name": "Yalidine Alger",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiId": "evidence-ok",
    "apiToken": "[REDACTED]",
    "departureWilaya": "16",
    "webhookSecret": "[REDACTED]"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2a7-QVyCA+pYLe8b0Qk0LVWf+QXBe5Y"

{
  "id": "<ACCOUNT_OK>",
  "system": "yalidine",
  "name": "Yalidine Alger",
  "status": "active",
  "credentialsUnchecked": false,
  "priceSync": {
    "syncedAt": null,
    "problem": null,
    "pending": true
  },
  "autoValidate": false,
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
  "config": {
    "departureWilaya": "16"
  },
  "credentials": {
    "apiId": {
      "isSet": true,
      "last4": null
    },
    "apiToken": {
      "isSet": true,
      "last4": "oken"
    },
    "webhookSecret": {
      "isSet": true,
      "last4": "cret"
    }
  },
  "webhookKey": "<WEBHOOK_KEY_OK>",
  "createdAt": "2026-12-24T03:48:10.498Z",
  "updatedAt": "2026-12-24T03:48:10.498Z"
}
```

### The carrier refuses it: 422, nothing saved

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "yalidine",
  "name": "Wrong token",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiId": "evidence-refused",
    "apiToken": "[REDACTED]",
    "departureWilaya": "16"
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
  "system": "yalidine",
  "name": "Yalidine Oran",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiId": "evidence-down",
    "apiToken": "[REDACTED]",
    "departureWilaya": "16"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"2a6-WB0a6o8nGn8sO4CQs4GEY3t/B+c"

{
  "id": "<ACCOUNT_DOWN>",
  "system": "yalidine",
  "name": "Yalidine Oran",
  "status": "active",
  "credentialsUnchecked": true,
  "priceSync": {
    "syncedAt": null,
    "problem": null,
    "pending": true
  },
  "autoValidate": false,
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
  "config": {
    "departureWilaya": "16"
  },
  "credentials": {
    "apiId": {
      "isSet": true,
      "last4": "down"
    },
    "apiToken": {
      "isSet": true,
      "last4": "oken"
    },
    "webhookSecret": {
      "isSet": false,
      "last4": null
    }
  },
  "webhookKey": "<WEBHOOK_KEY_DOWN>",
  "createdAt": "2026-12-24T03:48:10.821Z",
  "updatedAt": "2026-12-24T03:48:10.821Z"
}
```

