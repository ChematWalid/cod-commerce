# PUT /simulations/:id

Replaces the name and the values.

### Another business: 404, nothing changes

```http
PUT http://127.0.0.1:23100/simulations/<STUDY>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Taken over",
  "inputs": {
    "buyPrice": 1000,
    "salePrice": 1,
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

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"30-LASagxSADAvkQo3ZxML+hpCh4yE"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "statusCode": 404,
  "code": "simulation.not-found"
}
```

### A dearer sale price: 200

```http
PUT http://127.0.0.1:23100/simulations/<STUDY>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]
Content-Type: application/json

{
  "name": "Linen shirt",
  "inputs": {
    "buyPrice": 1000,
    "salePrice": 4000,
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

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"22c-v/3dkIA5cUNIf74Nm7bQ36OQc+s"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "id": "<STUDY>",
  "name": "Linen shirt",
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
  "createdAt": "2026-12-28T01:53:09.699Z",
  "updatedAt": "2026-12-28T01:53:10.702Z"
}
```

