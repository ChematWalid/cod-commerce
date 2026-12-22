# GET /delivery/carriers

The business's accounts, oldest first.

### Three accounts, none of the other business's

```http
GET http://127.0.0.1:23100/delivery/carriers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"572-n9e0n0uJqjEU4BpiAf+UiycDswM"

[
  {
    "id": "<ACCOUNT_CENTRE>",
    "system": "private-courier",
    "name": "Centre courier",
    "status": "active",
    "autoValidate": false,
    "writeOpeningNote": true,
    "openingAllowed": true,
    "overweightAllowanceKg": null,
    "overweightRate": null,
    "volumetricAllowance": null,
    "refundRates": {
      "home": null,
      "desk": null
    },
    "assignee": {
      "id": "5",
      "name": "Orders Member"
    },
    "config": {
      "member": "5"
    },
    "credentials": {},
    "webhookKey": null,
    "createdAt": "2026-12-22T06:46:52.077Z",
    "updatedAt": "2026-12-22T06:46:52.077Z"
  },
  {
    "id": "<ACCOUNT_EXPRESS>",
    "system": "private-courier",
    "name": "48HR 2 Express",
    "status": "active",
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
    "assignee": {
      "id": "5",
      "name": "Orders Member"
    },
    "config": {
      "member": "5"
    },
    "credentials": {},
    "webhookKey": null,
    "createdAt": "2026-12-22T06:46:52.287Z",
    "updatedAt": "2026-12-22T06:46:52.287Z"
  },
  {
    "id": "<ACCOUNT_SPARE>",
    "system": "private-courier",
    "name": "Spare courier",
    "status": "active",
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
    "assignee": {
      "id": "5",
      "name": "Orders Member"
    },
    "config": {
      "member": "5"
    },
    "credentials": {},
    "webhookKey": null,
    "createdAt": "2026-12-22T06:46:52.436Z",
    "updatedAt": "2026-12-22T06:46:52.436Z"
  }
]
```

