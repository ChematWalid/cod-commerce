# POST /delivery/carriers (Elogistia)

Connects an account after one small read at the carrier. The adapter is experimental, so it needs the platform flag `experimental-carriers.enabled`, seeded off.

### Flag off: the system is not available, 422

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "elogistia",
  "name": "Too early",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiKey": "[REDACTED]"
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

### The carrier accepts the key: 201, no credential in the answer

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "elogistia",
  "name": "Elogistia Alger",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiKey": "[REDACTED]"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"21f-ROGiMd7kWPRk2OC/IxI+Y7jvCu8"

{
  "id": "<ACCOUNT_OK>",
  "system": "elogistia",
  "name": "Elogistia Alger",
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
  "config": {},
  "credentials": {
    "apiKey": {
      "isSet": true,
      "last4": null
    }
  },
  "webhookKey": null,
  "createdAt": "2026-12-24T12:20:21.202Z",
  "updatedAt": "2026-12-24T12:20:21.202Z"
}
```

### The carrier refuses it: 422, nothing saved

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "elogistia",
  "name": "Wrong key",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiKey": "[REDACTED]"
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

### Another business's account: 404

```http
GET http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_OK>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-95syu9CJLLPAdGmN6hMngNq1noQ"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_OK>"
}
```

