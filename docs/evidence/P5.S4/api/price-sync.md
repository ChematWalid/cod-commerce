# POST /delivery/carriers/:id/price-sync

Asks for the account's prices to be read again. The worker's scheduled task `carrier-price-sync` does it within a minute and writes them into every pricing option that names the account (`delivery.carriers.edit`).

### Ask: 202, pending

```http
POST http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_OK>/price-sync
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 202 Accepted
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

### After the task: when prices were last written

```http
GET http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_OK>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2be-Gie4MCCVVB4svRRgr5kjYikdIUw"

{
  "id": "<ACCOUNT_OK>",
  "system": "yalidine",
  "name": "Yalidine Alger",
  "status": "active",
  "credentialsUnchecked": false,
  "priceSync": {
    "syncedAt": "2026-12-24T03:49:00.219Z",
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
etag: W/"a0-QFzg+lyos/r4nfmn9TNhyfPUSDs"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_OK>/price-sync"
}
```

### A carrier that gives no prices: 422

```http
POST http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_COURIER>/price-sync
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"a9-VhWsYDSqP0acu1aOMJahXreOZew"

{
  "statusCode": 422,
  "code": "carriers.system-unavailable",
  "message": "This delivery company is not available yet.",
  "path": "/delivery/carriers/<ACCOUNT_COURIER>/price-sync"
}
```

### A carrier that is down: its sign-in is still not checked

```http
GET http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_DOWN>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2b0-lJxJLl2doBOmCcp6MpqhBrt8V0U"

{
  "id": "<ACCOUNT_DOWN>",
  "system": "yalidine",
  "name": "Yalidine Oran",
  "status": "active",
  "credentialsUnchecked": true,
  "priceSync": {
    "syncedAt": null,
    "problem": "unavailable",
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

### A carrier that asked us to slow down (429, Retry-After)

```http
GET http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_SLOW>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2b2-pPvDxy6a/ONczgT0lVqUCIAOcsw"

{
  "id": "<ACCOUNT_SLOW>",
  "system": "yalidine",
  "name": "Yalidine Blida",
  "status": "active",
  "credentialsUnchecked": false,
  "priceSync": {
    "syncedAt": null,
    "problem": "rate_limited",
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
      "last4": "slow"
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
  "webhookKey": "<WEBHOOK_KEY_SLOW>",
  "createdAt": "2026-12-24T03:48:11.117Z",
  "updatedAt": "2026-12-24T03:48:11.117Z"
}
```

