# POST /finance/carriers/:agentId/charges/:entryId/correction

The company billed another amount. Needs `finance.carrier-balance.correct` and `finance.carrier-cash.view`.

### The company billed 180 for the return

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/<CHARGE_RETURN_FEE>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 180,
  "note": "The invoice says 180",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1b-2Anpi0PWAEe5MoIYgDWi4iWOWFg"
date: Sat, 02 Jan 2027 07:55:37 GMT

{
  "id": "265025223890305024"
}
```

### The same amount typed again: nothing is written

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/<CHARGE_RETURN_FEE>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 180,
  "note": "Checked again",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"b-yHl5CkQW7JVvNHB+r5i4h6FZPGk"
date: Sat, 02 Jan 2027 07:55:37 GMT

{
  "id": null
}
```

### A payment is no fee: 422

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/<CHARGE_PAYMENT>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 1,
  "note": "Wrong entry",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"9e-8D90KCL5O9kuSUHv4EkDXyw2nVw"
date: Sat, 02 Jan 2027 07:55:37 GMT

{
  "statusCode": 422,
  "code": "finance.charge-not-a-fee",
  "message": "Only a return fee, or collected money the delivery company takes back, can be corrected here."
}
```

### A member without a finance permission: 403

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/<CHARGE_RETURN_FEE>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 180,
  "note": "The invoice says 180",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"b4-W69vNVBDJ38A9X+Ht4jlBvjJ0KA"
date: Sat, 02 Jan 2027 07:55:45 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T07:55:45.028Z",
  "path": "/finance/carriers/<COURIER>/charges/<CHARGE_RETURN_FEE>/correction"
}
```

### Another business names it: 404

```http
POST http://127.0.0.1:23100/finance/carriers/<COURIER>/charges/<CHARGE_RETURN_FEE>/correction
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "amount": 180,
  "note": "The invoice says 180",
  "idempotencyKey": "<IDEMPOTENCY_KEY>"
}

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

