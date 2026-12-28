# GET /simulations/:id

One study with its results.

### Reopened with the same results

```http
GET http://127.0.0.1:23100/simulations/<STUDY>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"22b-G4bXmccXWnOUpDkYTIXVAc5bTXo"
date: Mon, 28 Dec 2026 01:53:10 GMT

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

### Another business: 404

```http
GET http://127.0.0.1:23100/simulations/<STUDY>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"30-LASagxSADAvkQo3ZxML+hpCh4yE"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "statusCode": 404,
  "code": "simulation.not-found"
}
```

