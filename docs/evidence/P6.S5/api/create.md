# POST /simulations

Saves a study once per `Idempotency-Key` (a uuid). The results are worked out on every read, never stored.

### Saved: 201 with the results

```http
POST http://127.0.0.1:23100/simulations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0001-4000-8000-000000000001

{
  "name": "Linen shirt",
  "inputs": {
    "buyPrice": 1000,
    "salePrice": 3000,
    "packagingCost": 50,
    "codFee": 0,
    "returnFee": 200,
    "deliveryFeeDifference": 0,
    "fixedCostsPerDay": 1000,
    "adBudgetPerDayUsd": 20,
    "adCostPerOrderUsd": 2,
    "usdRate": 250,
    "confirmationRate": 60,
    "deliveryRate": 70
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"22b-Tv+VjGP8QJzNahOrDkiJq79DFhs"
date: Mon, 28 Dec 2026 01:53:09 GMT

{
  "id": "<STUDY>",
  "name": "Linen shirt",
  "inputs": {
    "buyPrice": 1000,
    "salePrice": 3000,
    "packagingCost": 50,
    "codFee": 0,
    "returnFee": 200,
    "deliveryFeeDifference": 0,
    "fixedCostsPerDay": 1000,
    "adBudgetPerDayUsd": 20,
    "adCostPerOrderUsd": 2,
    "usdRate": 250,
    "confirmationRate": 60,
    "deliveryRate": 70
  },
  "outputs": {
    "ordersPerDay": 10,
    "deliveredPerDay": 4.2,
    "profitPerDay": 1740,
    "profitPerOrder": 174,
    "profitPerDelivered": 414,
    "costPerDelivered": 2586,
    "breakEvenAdCost": 645,
    "breakEvenAdCostUsd": 2.58
  },
  "createdAt": "2026-12-28T01:53:09.699Z",
  "updatedAt": "2026-12-28T01:53:09.699Z"
}
```

### The same key again: the first study, nothing new

```http
POST http://127.0.0.1:23100/simulations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0001-4000-8000-000000000001

{
  "name": "Linen shirt",
  "inputs": {
    "buyPrice": 1000,
    "salePrice": 3000,
    "packagingCost": 50,
    "codFee": 0,
    "returnFee": 200,
    "deliveryFeeDifference": 0,
    "fixedCostsPerDay": 1000,
    "adBudgetPerDayUsd": 20,
    "adCostPerOrderUsd": 2,
    "usdRate": 250,
    "confirmationRate": 60,
    "deliveryRate": 70
  }
}

HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
etag: W/"22b-G4bXmccXWnOUpDkYTIXVAc5bTXo"
date: Mon, 28 Dec 2026 01:53:09 GMT

{
  "id": "<STUDY>",
  "name": "Linen shirt",
  "inputs": {
    "codFee": 0,
    "usdRate": 250,
    "buyPrice": 1000,
    "returnFee": 200,
    "salePrice": 3000,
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
    "profitPerDay": 1740,
    "profitPerOrder": 174,
    "profitPerDelivered": 414,
    "costPerDelivered": 2586,
    "breakEvenAdCost": 645,
    "breakEvenAdCostUsd": 2.58
  },
  "createdAt": "2026-12-28T01:53:09.699Z",
  "updatedAt": "2026-12-28T01:53:09.699Z"
}
```

### The same key with other values: 422

```http
POST http://127.0.0.1:23100/simulations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json
Idempotency-Key: a1b2c3d4-0001-4000-8000-000000000001

{
  "name": "Linen shirt",
  "inputs": {
    "buyPrice": 1000,
    "salePrice": 3500,
    "packagingCost": 50,
    "codFee": 0,
    "returnFee": 200,
    "deliveryFeeDifference": 0,
    "fixedCostsPerDay": 1000,
    "adBudgetPerDayUsd": 20,
    "adCostPerOrderUsd": 2,
    "usdRate": 250,
    "confirmationRate": 60,
    "deliveryRate": 70
  }
}

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"3d-BZY1ljUm9nyc72ts4JVOAZpK6Rg"
date: Mon, 28 Dec 2026 01:53:09 GMT

{
  "statusCode": 422,
  "code": "simulation.idempotency-key-reused"
}
```

### No key: 400

```http
POST http://127.0.0.1:23100/simulations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Linen shirt",
  "inputs": {
    "buyPrice": 1000,
    "salePrice": 3000,
    "packagingCost": 50,
    "codFee": 0,
    "returnFee": 200,
    "deliveryFeeDifference": 0,
    "fixedCostsPerDay": 1000,
    "adBudgetPerDayUsd": 20,
    "adCostPerOrderUsd": 2,
    "usdRate": 250,
    "confirmationRate": 60,
    "deliveryRate": 70
  }
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"3f-9amBfvb4Zya9BCIn5bFCAgwgeWo"
date: Mon, 28 Dec 2026 01:53:09 GMT

{
  "statusCode": 400,
  "code": "simulation.idempotency-key-required"
}
```

### Refused values name their fields: 400

```http
POST http://127.0.0.1:23100/simulations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": " ",
  "inputs": {
    "buyPrice": 1000,
    "salePrice": -1,
    "packagingCost": 50,
    "codFee": 0,
    "returnFee": 200,
    "deliveryFeeDifference": 0,
    "fixedCostsPerDay": 1000,
    "adBudgetPerDayUsd": 20,
    "adCostPerOrderUsd": 2,
    "usdRate": 250,
    "confirmationRate": 60,
    "deliveryRate": 70
  }
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"59-L4WCJS5YpKiL2i5LYpUDJ1sxwMg"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "statusCode": 400,
  "code": "simulation.invalid-input",
  "fields": [
    "name",
    "inputs.salePrice"
  ]
}
```

### A member without the permission: 403

```http
POST http://127.0.0.1:23100/simulations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Linen shirt",
  "inputs": {
    "buyPrice": 1000,
    "salePrice": 3000,
    "packagingCost": 50,
    "codFee": 0,
    "returnFee": 200,
    "deliveryFeeDifference": 0,
    "fixedCostsPerDay": 1000,
    "adBudgetPerDayUsd": 20,
    "adCostPerOrderUsd": 2,
    "usdRate": 250,
    "confirmationRate": 60,
    "deliveryRate": 70
  }
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"76-POpvtZehqb13ML4j1JmngKWAXg4"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T01:53:10.171Z",
  "path": "/simulations"
}
```

