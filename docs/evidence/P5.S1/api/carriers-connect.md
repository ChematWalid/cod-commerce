# POST /delivery/carriers

Connects an account. A Private Courier needs an active team member of the business. Two accounts of one system coexist, told apart by name. Needs `delivery.carriers.connect` on every store. No answer holds a credential's value (this system has none).

### Connect a courier: 201, Active, with its assigned employee

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "private-courier",
  "name": "Centre courier",
  "autoValidate": false,
  "writeOpeningNote": true,
  "openingAllowed": true,
  "fields": {
    "member": "5"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1cf-EucyrXl+L98+s8HeGz9Y6cKRcdU"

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
}
```

### A second account of the same system, named 48HR 2 Express

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "private-courier",
  "name": "48HR 2 Express",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "member": "5"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1d0-MLFPKbqabRLIKXoS/Z510UbEKK4"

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
}
```

### A third, deleted again in carriers-delete.md

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "private-courier",
  "name": "Spare courier",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "member": "5"
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"1cf-2ZE8XB5rpyMN5RmuQN2XHlmCTfM"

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
```

### A member who is not on the team: 422

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "private-courier",
  "name": "Nobody",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "member": "999999999"
  }
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"88-Nf3IxOFYHutrFGcbywI0jpkksq8"

{
  "statusCode": 422,
  "code": "carriers.assignee-not-eligible",
  "message": "Choose an active member of your team.",
  "path": "/delivery/carriers"
}
```

### Another business's member answers the same: 422, nothing written

```http
POST http://127.0.0.1:23100/delivery/carriers
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "system": "private-courier",
  "name": "Their courier",
  "autoValidate": false,
  "writeOpeningNote": false,
  "openingAllowed": true,
  "fields": {
    "member": "3"
  }
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"88-Nf3IxOFYHutrFGcbywI0jpkksq8"

{
  "statusCode": 422,
  "code": "carriers.assignee-not-eligible",
  "message": "Choose an active member of your team.",
  "path": "/delivery/carriers"
}
```

