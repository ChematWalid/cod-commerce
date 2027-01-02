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
    "264925188565504000"
  ],
  "agentId": "264925186816479232",
  "locationId": "264925160534970368"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-oUrLgMaZvlt4QRy/cvuSc0dTlMU"
date: Sat, 02 Jan 2027 01:18:08 GMT

{
  "dispatchBatchId": "264925193007271936",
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
    "264925190364860416"
  ],
  "agentId": "264925186816479232",
  "locationId": "264925159498977280"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-VT8KY+l3WjC5/tfPSk8rwm7lf4g"
date: Sat, 02 Jan 2027 01:18:10 GMT

{
  "dispatchBatchId": "264925202285072384",
  "preflightFailures": []
}
```

### Send the kept order from a chosen location

```http
POST http://127.0.0.1:23100/orders/dispatch
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "ids": [
    "264925221918609408"
  ],
  "agentId": "264925186816479232",
  "locationId": "<STORE_DEMO>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-uNAVSaDvn4Hb3dIY6rgsJeGZBQw"
date: Sat, 02 Jan 2027 01:18:15 GMT

{
  "dispatchBatchId": "264925222493229056",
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
    "264925192373932032"
  ],
  "agentId": "264925186816479232"
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"103-JEbTn+VM+6jpZlTJQxAoN9WzGms"
date: Sat, 02 Jan 2027 01:18:18 GMT

{
  "preflightFailures": [
    {
      "codOrderId": "264925192373932032",
      "reason": "locationShort",
      "detail": null,
      "unitsAt": [
        {
          "item": "Synthetic linen bag - Red",
          "location": "Demo Store",
          "quantity": 11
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
    "264925192373932032"
  ],
  "agentId": "264925186816479232",
  "locationId": "<STORE_DEMO>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-Tq8+xz4uvZMbB01kk2EOswnjTI8"
date: Sat, 02 Jan 2027 01:21:59 GMT

{
  "dispatchBatchId": "264926165146275840",
  "preflightFailures": []
}
```

