# A carrier that can be connected and not used yet (Zimou)

Its API document is not public, so nothing is ever sent to it.

### Connect: 201, not checked

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "zimou",
  "name": "Zimou",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": false,
  "fields": {
    "apiToken": "[REDACTED]"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1ec-C3UhDcGqFyPteHTaLs20gsXt42I"

{
  "id": "<ACCOUNT_ZIMOU>",
  "system": "zimou",
  "name": "Zimou",
  "status": "active",
  "credentialsUnchecked": true,
  "connectOnly": true,
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": false,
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
  "createdAt": "2026-12-24T12:25:06.741Z",
  "updatedAt": "2026-12-24T12:25:06.741Z"
}
```

### Dispatch with it: refused before anything is queued

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261831555440185344"
  ],
  "agentId": "<ACCOUNT_ZIMOU>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"8b-L9ZKbILVvfU8Z90yKkESNgbDcUA"

{
  "dispatchBatchId": "261831556677505024",
  "preflightFailures": [
    {
      "codOrderId": "261831555440185344",
      "reason": "carrierNotReady",
      "detail": null
    }
  ]
}
```

