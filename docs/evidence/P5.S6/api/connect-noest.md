# POST /delivery/carriers (NOEST)

NOEST has no public API document, so its account is only saved: `connectOnly`, and its sign-in is never checked.

### Saved, not checked: 201

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "noest",
  "name": "NOEST Alger",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "userGuid": "[REDACTED]",
    "apiToken": "[REDACTED]"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"21a-6OgxrQ3+Hh2EWwo8jxd3OyeW1AE"

{
  "id": "<ACCOUNT_NOEST>",
  "system": "noest",
  "name": "NOEST Alger",
  "status": "active",
  "credentialsUnchecked": true,
  "connectOnly": true,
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
    "userGuid": {
      "isSet": true,
      "last4": "guid"
    },
    "apiToken": {
      "isSet": true,
      "last4": "oken"
    }
  },
  "webhookKey": null,
  "createdAt": "2026-12-24T13:27:23.564Z",
  "updatedAt": "2026-12-24T13:27:23.564Z"
}
```

