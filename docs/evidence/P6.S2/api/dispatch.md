# POST /orders/dispatch, with a location

`locationId` is the location the parcel leaves from; without it, the default. A location that lacks the units refuses the order.

### Send the hub order from a chosen location

```http
POST http://127.0.0.1:23100/orders/dispatch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "263626046425796608"
  ],
  "agentId": "263626044680966144",
  "locationId": "263626030206423040"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-AlRbapuTN8CEL6af/rcKgC2CR7I"
date: Tue, 29 Dec 2026 11:15:48 GMT

{
  "dispatchBatchId": "263626050922090496",
  "preflightFailures": []
}
```

### Send the waiting order from a chosen location

```http
POST http://127.0.0.1:23100/orders/dispatch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "263626048359370752"
  ],
  "agentId": "263626044680966144",
  "locationId": "263626029178818560"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-8rt4ex6a9l+/XxajNGz6x0Ku28w"
date: Tue, 29 Dec 2026 11:15:50 GMT

{
  "dispatchBatchId": "263626060401217536",
  "preflightFailures": []
}
```

### Before: the default location lacks the unit

```http
POST http://127.0.0.1:23100/orders/dispatch/preflight
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "263626050255196160"
  ],
  "agentId": "263626044680966144"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"103-WzFxcZM34JGOhJv3Ee8WwwjygP0"
date: Tue, 29 Dec 2026 11:15:56 GMT

{
  "preflightFailures": [
    {
      "codOrderId": "263626050255196160",
      "reason": "locationShort",
      "detail": null,
      "unitsAt": [
        {
          "item": "Synthetic linen bag - Red",
          "location": "Demo Store",
          "quantity": 12
        },
        {
          "item": "Synthetic linen bag - Red",
          "location": "Oran depot",
          "quantity": 7
        }
      ]
    }
  ]
}
```

### Send the short order from a chosen location

```http
POST http://127.0.0.1:23100/orders/dispatch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "263626050255196160"
  ],
  "agentId": "263626044680966144",
  "locationId": "<STORE_DEMO>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-/XyaI3QxRGwuXpukH7NMWJw+ZH0"
date: Tue, 29 Dec 2026 11:18:14 GMT

{
  "dispatchBatchId": "263626661457563648",
  "preflightFailures": []
}
```

