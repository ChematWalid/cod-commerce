# POST /orders/dispatch with a Maystro account

Maystro wants a product of its own for each variant. It is made at the first dispatch and reused by the next, one after the other here.

### Dispatch: 202

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261847244725030912"
  ],
  "agentId": "<ACCOUNT_MAYSTRO>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-WOIh8AOde1H/NRNfGXrQ8qcPBrQ"

{
  "dispatchBatchId": "261847245354176512",
  "preflightFailures": []
}
```

### The worker has created the parcel at the carrier

```http
GET http://127.0.0.1:23100/orders/dispatch/261847245354176512
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13a-Syp7a2og4gywQDGPdSVMHFeQKa0"

{
  "dispatchBatchId": "261847245354176512",
  "dispatchedOrders": [
    "261847244725030912"
  ],
  "nonDispatchedOrders": [],
  "wrongPhone": [],
  "provinceUnavailable": [],
  "townUnavailable": [],
  "stockShort": [],
  "carrierAuthFailed": [],
  "carrierRateLimited": [],
  "senderBalanceRequired": [],
  "validationQueued": [],
  "failureReasons": [],
  "pending": []
}
```

### Dispatch: 202

```http
POST http://127.0.0.1:23100/orders/dispatch
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "ids": [
    "261847255789604864"
  ],
  "agentId": "<ACCOUNT_MAYSTRO>"
}

HTTP/1.1 202 Accepted
content-type: application/json; charset=utf-8
etag: W/"3f-VUa7AzTD9Ry158a663RsclT09oQ"

{
  "dispatchBatchId": "261847256464887808",
  "preflightFailures": []
}
```

### The worker has created the parcel at the carrier

```http
GET http://127.0.0.1:23100/orders/dispatch/261847256464887808
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"13a-5DIVrb0QomZL06L9kdofBPYZlgs"

{
  "dispatchBatchId": "261847256464887808",
  "dispatchedOrders": [
    "261847255789604864"
  ],
  "nonDispatchedOrders": [],
  "wrongPhone": [],
  "provinceUnavailable": [],
  "townUnavailable": [],
  "stockShort": [],
  "carrierAuthFailed": [],
  "carrierRateLimited": [],
  "senderBalanceRequired": [],
  "validationQueued": [],
  "failureReasons": [],
  "pending": []
}
```

### The first parcel, with the carrier's own number

```http
GET http://127.0.0.1:23100/orders/261847244725030912/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"15d-VeSm46g9jnw0T6IhpXkKcC9/AZk"

{
  "parcel": {
    "id": "261847245354176513",
    "state": "dispatched",
    "reason": null,
    "agent": {
      "id": "<ACCOUNT_MAYSTRO>",
      "name": "Maystro Alger",
      "system": "maystro"
    },
    "trackingNumber": "MAY-SYN0001",
    "trackingStatus": "to-desk",
    "openingAllowed": false,
    "createdAt": "2026-12-24T13:27:28.179Z",
    "dispatchedAt": "2026-12-24T13:27:28.281Z",
    "orderDisagrees": false,
    "check": null
  }
}
```

### The second parcel

```http
GET http://127.0.0.1:23100/orders/261847255789604864/parcel
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"15d-lWODJwZGSTgkttHT0XAgbGFpBlk"

{
  "parcel": {
    "id": "261847256464887809",
    "state": "dispatched",
    "reason": null,
    "agent": {
      "id": "<ACCOUNT_MAYSTRO>",
      "name": "Maystro Alger",
      "system": "maystro"
    },
    "trackingNumber": "MAY-SYN0002",
    "trackingStatus": "to-desk",
    "openingAllowed": false,
    "createdAt": "2026-12-24T13:27:30.828Z",
    "dispatchedAt": "2026-12-24T13:27:30.983Z",
    "orderDisagrees": false,
    "check": null
  }
}
```

### What the synthetic carrier was asked to make: one product, two orders

```console
$ GET http://carrier:8790/__counts (the two creates)
POST b.maystro-delivery.com/api/stores/orders/  2
POST backend.maystro-delivery.com/api/stores/product/  1
```

