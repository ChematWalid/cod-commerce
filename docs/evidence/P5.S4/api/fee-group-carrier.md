# createDeliveryFeeGroup with a carrier account (issue 622)

A pricing option may name one of the business's own carrier accounts.

### The business's own account

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: CHANNEL_DEMO

{
  "query": "mutation … createDeliveryFeeGroup",
  "variables": {
    "input": {
      "name": "Prix Yalidine",
      "carrierId": "<ACCOUNT_OK>",
      "rates": "one row per wilaya, at the default prices"
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"78-xFhdB+RSUZ0ArdnHrkn9cltsE+c"
date: Thu, 24 Dec 2026 03:48:12 GMT

{
  "data": {
    "createDeliveryFeeGroup": {
      "id": "<GROUP>",
      "name": "Prix Yalidine",
      "carrierId": "<ACCOUNT_OK>"
    }
  }
}
```

### Another business names the same account: carrier not found

```http
POST http://127.0.0.1:23100/admin-api?languageCode=en
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: CHANNEL_SECOND

{
  "query": "mutation … createDeliveryFeeGroup",
  "variables": {
    "input": {
      "name": "Smuggled",
      "carrierId": "<ACCOUNT_OK>",
      "rates": "one row per wilaya"
    }
  }
}

HTTP/1.1 200 OK
cache-control: no-store
content-type: application/json; charset=utf-8
etag: W/"bc-sBJMm1WJuEAvFlc0MGnoSBDndxM"
date: Thu, 24 Dec 2026 03:48:12 GMT

{
  "errors": [
    {
      "message": "Carrier not found.",
      "locations": [
        {
          "line": 1,
          "column": 45
        }
      ],
      "path": [
        "createDeliveryFeeGroup"
      ],
      "extensions": {
        "code": "delivery-pricing.carrier-not-found"
      }
    }
  ],
  "data": null
}
```

