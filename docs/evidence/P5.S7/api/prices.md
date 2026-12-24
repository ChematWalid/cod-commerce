# Elogistia prices in a pricing option

The scheduled task `carrier-price-sync` read them. A wilaya of law 26-06 takes the price of the wilaya it came from.

### When prices were last written

```http
GET http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_OK>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"236-EsnYkKPSAGpRePswFTVxg4z0OF4"

{
  "id": "<ACCOUNT_OK>",
  "system": "elogistia",
  "name": "Elogistia Alger",
  "status": "active",
  "credentialsUnchecked": false,
  "priceSync": {
    "syncedAt": "2026-12-24T12:21:00.101Z",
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

### The base prices

```console
$ select the base prices of wilayas 16, 31 and 68 of the option
16  home 400  desk 250
31  home 700  desk 250
68  home 700  desk 250
```

