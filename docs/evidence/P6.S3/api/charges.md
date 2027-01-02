# GET /finance/carriers/:agentId/charges

What a delivery company charges. Needs `finance.carrier-cash.view`.

### Two return fees, and money given back for a parcel found again

```http
GET http://127.0.0.1:23100/finance/carriers/<COURIER>/charges
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"331-mtqFsYHgUWsSfnasVB3QOLLG8TI"
date: Sat, 02 Jan 2027 07:55:37 GMT

{
  "rows": [
    {
      "id": "265025221143035904",
      "occurredAt": "2027-01-02T07:55:36.000Z",
      "kind": "compensation-returned",
      "amount": 2000,
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_LOST_GIVEN_BACK>",
      "parcelId": "<PARCEL_LOST_GIVEN_BACK>",
      "aboutEntryId": null,
      "actorId": "2",
      "note": null
    },
    {
      "id": "<CHARGE_RETURN_FEE>",
      "occurredAt": "2027-01-02T07:55:11.196Z",
      "kind": "return-fee",
      "amount": 250,
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_RETURNED>",
      "parcelId": "265025087466373128",
      "aboutEntryId": null,
      "actorId": null,
      "note": null
    },
    {
      "id": "265025114356060160",
      "occurredAt": "2027-01-02T07:55:11.045Z",
      "kind": "return-fee",
      "amount": 250,
      "storeId": "<STORE_DEMO>",
      "codOrderId": "<ORDER_BILLED>",
      "parcelId": "265025087466373127",
      "aboutEntryId": null,
      "actorId": null,
      "note": null
    }
  ],
  "nextCursor": null,
  "open": "2500",
  "members": {
    "2": "Demo Owner"
  }
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/carriers/<COURIER>/charges
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"96-bramkQGyGwRgNh6BUI83ws2RYIk"
date: Sat, 02 Jan 2027 07:55:44 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:44.989Z",
  "path": "/finance/carriers/<COURIER>/charges"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/finance/carriers/<COURIER>/charges
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"66-rLJGc447wyUc9QS9UFEzR94g8L0"
date: Sat, 02 Jan 2027 07:55:46 GMT

{
  "statusCode": 404,
  "code": "finance.carrier-not-found",
  "message": "This delivery company was not found."
}
```

