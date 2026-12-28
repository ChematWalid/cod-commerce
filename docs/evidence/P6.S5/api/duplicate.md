# POST /simulations/:id/duplicate

A copy under the name the caller gives, made once per `Idempotency-Key`.

### Another business: 404

```http
POST http://127.0.0.1:23100/simulations/<STUDY>/duplicate
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0002-4000-8000-000000000002

{
  "name": "Copy"
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"30-LASagxSADAvkQo3ZxML+hpCh4yE"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "statusCode": 404,
  "code": "simulation.not-found"
}
```

### Copied: 201

```http
POST http://127.0.0.1:23100/simulations/<STUDY>/duplicate
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0002-4000-8000-000000000002

{
  "name": "Copy of Linen shirt"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"234-dhxO+E/TMG/2Rq+2FLngcGKqmS4"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "id": "<STUDY_COPY>",
  "name": "Copy of Linen shirt",
  "inputs": {
    "codFee": 0,
    "usdRate": 250,
    "buyPrice": 1000,
    "returnFee": 200,
    "salePrice": 4000,
    "deliveryRate": 70,
    "packagingCost": 50,
    "confirmationRate": 60,
    "fixedCostsPerDay": 1000,
    "adBudgetPerDayUsd": 20,
    "adCostPerOrderUsd": 2,
    "deliveryFeeDifference": 0
  },
  "outputs": {
    "ordersPerDay": 10,
    "deliveredPerDay": 4.2,
    "profitPerDay": 5940,
    "profitPerOrder": 594,
    "profitPerDelivered": 1414,
    "costPerDelivered": 2586,
    "breakEvenAdCost": 995,
    "breakEvenAdCostUsd": 3.98
  },
  "createdAt": "2026-12-28T01:53:10.810Z",
  "updatedAt": "2026-12-28T01:53:10.810Z"
}
```

### The same key again: the first copy, nothing new

```http
POST http://127.0.0.1:23100/simulations/<STUDY>/duplicate
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0002-4000-8000-000000000002

{
  "name": "Copy of Linen shirt"
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"234-dhxO+E/TMG/2Rq+2FLngcGKqmS4"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "id": "<STUDY_COPY>",
  "name": "Copy of Linen shirt",
  "inputs": {
    "codFee": 0,
    "usdRate": 250,
    "buyPrice": 1000,
    "returnFee": 200,
    "salePrice": 4000,
    "deliveryRate": 70,
    "packagingCost": 50,
    "confirmationRate": 60,
    "fixedCostsPerDay": 1000,
    "adBudgetPerDayUsd": 20,
    "adCostPerOrderUsd": 2,
    "deliveryFeeDifference": 0
  },
  "outputs": {
    "ordersPerDay": 10,
    "deliveredPerDay": 4.2,
    "profitPerDay": 5940,
    "profitPerOrder": 594,
    "profitPerDelivered": 1414,
    "costPerDelivered": 2586,
    "breakEvenAdCost": 995,
    "breakEvenAdCostUsd": 3.98
  },
  "createdAt": "2026-12-28T01:53:10.810Z",
  "updatedAt": "2026-12-28T01:53:10.810Z"
}
```

