# POST /delivery/carriers (Maystro)

The token is checked by reading the carrier's wilayas. The store id is no secret and is shown.

### The carrier accepts the token: 201

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "maystro",
  "name": "Maystro Alger",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "apiToken": "[REDACTED]",
    "storeId": "11111111-1111-4111-8111-111111111111"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"213-gj+UAkvk/usE5VeDpvKPKvka1vg"

{
  "id": "<ACCOUNT_MAYSTRO>",
  "system": "maystro",
  "name": "Maystro Alger",
  "status": "active",
  "credentialsUnchecked": false,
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
    "storeId": "11111111-1111-4111-8111-111111111111"
  },
  "credentials": {
    "apiToken": {
      "isSet": true,
      "last4": "oken"
    }
  },
  "webhookKey": null,
  "createdAt": "2026-12-24T13:27:23.427Z",
  "updatedAt": "2026-12-24T13:27:23.427Z"
}
```

