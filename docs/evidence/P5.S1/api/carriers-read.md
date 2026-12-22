# GET /delivery/carriers/:id

One account; another business's id answers like an unknown one.

### One account

```http
GET http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_CENTRE>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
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

### Another business's account: 404

```http
GET http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_SECOND>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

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

