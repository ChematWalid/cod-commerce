# GET /finance/exchange-rates

The exchange rates set so far. Needs `finance.ad-spend.view`.

### Of two for one day the newer comes first, and counts

```http
GET http://127.0.0.1:23100/finance/exchange-rates
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"26d-w326ynq0UkZE7GulIWgjNjX+THs"
date: Sat, 02 Jan 2027 09:39:27 GMT

{
  "rows": [
    {
      "id": "265051354697826304",
      "currency": "USD",
      "dzdPer100": 24900,
      "validFrom": "2027-01-02",
      "actorId": "2",
      "createdAt": "2027-01-02T09:39:27.376Z"
    },
    {
      "id": "265049867892555776",
      "currency": "USD",
      "dzdPer100": 24800,
      "validFrom": "2027-01-02",
      "actorId": "2",
      "createdAt": "2027-01-02T09:33:32.894Z"
    },
    {
      "id": "265051355515715584",
      "currency": "USD",
      "dzdPer100": 24600,
      "validFrom": "2027-01-01",
      "actorId": "2",
      "createdAt": "2027-01-02T09:39:27.571Z"
    },
    {
      "id": "265049867678646272",
      "currency": "USD",
      "dzdPer100": 24550,
      "validFrom": "2026-11-01",
      "actorId": "2",
      "createdAt": "2027-01-02T09:33:32.843Z"
    }
  ],
  "nextCursor": null,
  "members": {
    "2": "Demo Owner"
  }
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/exchange-rates
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"81-PROzjZ6wri6nbmSv9veOdrjizck"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.249Z",
  "path": "/finance/exchange-rates"
}
```

