# PUT /delivery/carriers/:id/refund-rates

What the carrier bills for a returned parcel, whole DZD; null means the business default.

### Set both

```http
PUT http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_CENTRE>/refund-rates
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "home": 350,
  "desk": 250
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1cd-pCYyRB9L3VwdRzPm+DqfjuzRk54"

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
    "home": 350,
    "desk": 250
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
  "updatedAt": "2026-12-22T06:46:53.582Z"
}
```

### Another business's account: 404

```http
PUT http://127.0.0.1:23100/delivery/carriers/<ACCOUNT_SECOND>/refund-rates
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "home": 350,
  "desk": 250
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"a2-T6s6/vVoRn6VGC6BMbCONCDq3Wg"

{
  "statusCode": 404,
  "code": "carriers.account-not-found",
  "message": "Delivery company account not found.",
  "path": "/delivery/carriers/<ACCOUNT_SECOND>/refund-rates"
}
```

