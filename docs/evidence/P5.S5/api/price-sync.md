# POST /delivery/carriers/:id/price-sync

A pricing option names the account; the worker's task `carrier-price-sync` writes the carrier's prices into it.

### Ask: 202, pending

```http
POST http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_OK>/price-sync
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 202 Accepted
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

### After the task: when prices were last written

```http
GET http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_OK>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"22e-J17baYOAezF4oTY6vLAmLMJ98gI"

{
  "id": "<ACCOUNT_OK>",
  "system": "dhd",
  "name": "DHD Alger",
  "status": "active",
  "credentialsUnchecked": false,
  "priceSync": {
    "syncedAt": "2026-12-24T14:05:00.104Z",
    "problem": null,
    "pending": false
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

### The carrier's prices in the pricing option

```console
$ select the base prices of wilayas 09, 16 and 31 of the option
09  home 600  desk 450
16  home 400  desk 250
31  home 600  desk 450
```

### Another business's account: 404

```http
POST http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_OK>/price-sync
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"a0-xNyo8ijspIdgLUiITK73KsMaB70"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_OK>/price-sync"
}
```

