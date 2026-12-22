# PATCH /delivery/carriers/:id

An omitted field keeps its stored value. Needs `delivery.carriers.edit` on every store.

### Turn the opening note on

```http
PATCH http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_EXPRESS>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "openingAllowed": true,
  "writeOpeningNote": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1cf-bnDtI9ba5rqjv3XR0Tlr7MNEBY4"

{
  "id": "<ACCOUNT_EXPRESS>",
  "system": "private-courier",
  "name": "48HR 2 Express",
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
  "createdAt": "2026-12-22T06:46:52.287Z",
  "updatedAt": "2026-12-22T06:46:53.264Z"
}
```

### Another business's account: 404, unchanged

```http
PATCH http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_SECOND>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "name": "Taken over"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"95-FXMoe3fwF5/d/WVbWTTM9NHOD38"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_SECOND>"
}
```

