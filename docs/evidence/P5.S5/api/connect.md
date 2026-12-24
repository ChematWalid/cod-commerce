# POST /delivery/carriers (Ecotrack)

Connects an account after one request that checks the token. The generic system takes the carrier's address, a named company only the token. No answer holds a credential.

### The generic system, with the carrier's address: 201

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "ecotrack",
  "name": "Ecotrack Oran",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "baseUrl": "https://carrier.example.test",
    "apiToken": "[REDACTED]"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"248-it+AS5mjjJFicacIEOWX/lrD44Q"

{
  "id": "<ACCOUNT_GENERIC>",
  "system": "ecotrack",
  "name": "Ecotrack Oran",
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
    "baseUrl": "https://carrier.example.test"
  },
  "credentials": {
    "apiToken": {
      "isSet": true,
      "last4": "oken"
    }
  },
  "webhookKey": null,
  "createdAt": "2026-12-24T14:04:07.218Z",
  "updatedAt": "2026-12-24T14:04:07.218Z"
}
```

### A named company, token only: 201

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "dhd",
  "name": "DHD Alger",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiToken": "[REDACTED]"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"217-yRIoGACgfGGRqapbrCjH5TfuR5A"

{
  "id": "<ACCOUNT_OK>",
  "system": "dhd",
  "name": "DHD Alger",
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
    "apiToken": {
      "isSet": true,
      "last4": "oken"
    }
  },
  "webhookKey": null,
  "createdAt": "2026-12-24T14:04:07.383Z",
  "updatedAt": "2026-12-24T14:04:07.383Z"
}
```

