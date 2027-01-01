# GET /simulations

The business's saved studies.

### The owner's list

```http
GET http://127.0.0.1:23100/simulations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"22d-ZSIXWJGPVbOUknjYFVq6/SRwYJw"
date: Mon, 28 Dec 2026 01:53:10 GMT

[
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
]
```

### Another business sees none of them

```http
GET http://127.0.0.1:23100/simulations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2-l9Fw4VUO7kr8CvBlt4zaMCqXZ0w"
date: Mon, 28 Dec 2026 01:53:10 GMT

[]
```

### A member without the permission: 403

```http
GET http://127.0.0.1:23100/simulations
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"76-WvXxJGpVzFVHUtpT9RRhTz1AkJ8"
date: Mon, 28 Dec 2026 01:53:10 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-28T01:53:10.453Z",
  "path": "/simulations"
}
```

