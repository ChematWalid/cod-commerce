# GET /finance/pnl

The profit report. Needs `finance.profit.view`; what costs are for needs `finance.expenses.view`.

### Three days, today among them

```http
GET http://127.0.0.1:23100/finance/pnl?from=2026-12-31&to=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"653-Oht7aCkIOpL1tPLOpeUnTp+I8qM"
date: Sat, 02 Jan 2027 09:39:27 GMT

{
  "days": {
    "from": "2026-12-31",
    "to": "2027-01-02"
  },
  "groups": [
    {
      "key": "collected",
      "amount": 145500,
      "parts": [
        {
          "line": "goods",
          "amount": 145500
        }
      ],
      "percent": 100
    },
    {
      "key": "goods",
      "amount": -13660,
      "parts": [
        {
          "line": "goods-cost",
          "amount": -10800
        },
        {
          "line": "goods-lost",
          "amount": 0
        },
        {
          "line": "stock-lost",
          "amount": -2860
        },
        {
          "line": "packaging-used",
          "amount": 0
        }
      ],
      "percent": -9
    },
    {
      "key": "delivery",
      "amount": 2500,
      "parts": [
        {
          "line": "delivery-charged",
          "amount": 2500
        },
        {
          "line": "carrier-delivery-fees",
          "amount": 0
        }
      ],
      "percent": 2
    },
    {
      "key": "returns",
      "amount": -200,
      "parts": [
        {
          "line": "return-fees",
          "amount": -200
        },
        {
          "line": "refunds",
          "amount": 0
        }
      ],
      "percent": 0
    },
    {
      "key": "ads",
      "amount": -32025,
      "parts": [
        {
          "line": "ad-spend",
          "amount": -32025,
          "categories": [
            {
              "key": "meta",
              "amount": -26225
            },
            {
              "key": "tiktok",
              "amount": -5800
            }
          ]
        }
      ],
      "percent": -22
    },
    {
      "key": "expenses",
      "amount": -84900,
      "parts": [
        {
          "line": "expenses",
          "amount": -84900,
          "categories": [
            {
              "key": "packaging",
              "amount": -100
            },
            {
              "key": "photo-shoot",
              "amount": -12300
            },
            {
              "key": "rent",
              "amount": -25500
            },
            {
              "key": "salaries",
              "amount": -47000
            }
          ]
        }
      ],
      "percent": -58
    }
  ],
  "grossProfit": {
    "amount": 134140,
    "percent": 92
  },
  "netProfit": {
    "amount": 17215,
    "percent": 12
  },
  "sharedElsewhere": null,
  "missing": [
    {
      "key": "buy-prices",
      "count": 1
    },
    {
      "key": "missing-units",
      "count": 3
    }
  ],
  "missingCount": 2,
  "changedSince": null,
  "perDelivered": {
    "state": "incomplete"
  },
  "adCostPerDelivered": 6405,
  "deliveryRate": {
    "percent": 83,
    "of": 6,
    "count": 5
  },
  "confirmationRate": {
    "percent": 78,
    "of": 9,
    "count": 7
  },
  "series": [
    {
      "day": "2026-12-31",
      "collected": 36000,
      "costs": 2200,
      "net": 33800
    },
    {
      "day": "2027-01-01",
      "collected": 0,
      "costs": 18000,
      "net": -18000
    },
    {
      "day": "2027-01-02",
      "collected": 109500,
      "costs": 108085,
      "net": 1415
    }
  ]
}
```

### More than 366 days: 422

```http
GET http://127.0.0.1:23100/finance/pnl?from=2025-01-01&to=2026-12-31
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"60-aKedbPoEayFUoaMKImB5UZBEqW8"
date: Sat, 02 Jan 2027 09:39:27 GMT

{
  "statusCode": 422,
  "code": "finance.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/pnl?from=2026-12-31&to=2027-01-02&storeId=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"af-jJH7XMKnGV+LkY+QcwX7CyrdNJw"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.294Z",
  "path": "/finance/pnl?from=2026-12-31&to=2027-01-02&storeId=<STORE_DEMO>"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/finance/pnl?from=2026-12-31&to=2027-01-02&storeId=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"59-9/igCvNsWXRUq+3Lk01egTHYnS0"
date: Sat, 02 Jan 2027 09:39:30 GMT

{
  "statusCode": 404,
  "code": "finance.store-not-found",
  "message": "This store was not found."
}
```

### With `finance.profit.view` only: not what the costs are for

```http
GET http://127.0.0.1:23100/finance/pnl?from=2026-12-31&to=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"56b-n+yOtsJT4T6kmSvT/Y2+MdePzzs"
date: Sat, 02 Jan 2027 09:39:32 GMT

{
  "days": {
    "from": "2026-12-31",
    "to": "2027-01-02"
  },
  "groups": [
    {
      "key": "collected",
      "amount": 145500,
      "parts": [
        {
          "line": "goods",
          "amount": 145500
        }
      ],
      "percent": 100
    },
    {
      "key": "goods",
      "amount": -13660,
      "parts": [
        {
          "line": "goods-cost",
          "amount": -10800
        },
        {
          "line": "goods-lost",
          "amount": 0
        },
        {
          "line": "stock-lost",
          "amount": -2860
        },
        {
          "line": "packaging-used",
          "amount": 0
        }
      ],
      "percent": -9
    },
    {
      "key": "delivery",
      "amount": 2500,
      "parts": [
        {
          "line": "delivery-charged",
          "amount": 2500
        },
        {
          "line": "carrier-delivery-fees",
          "amount": 0
        }
      ],
      "percent": 2
    },
    {
      "key": "returns",
      "amount": -200,
      "parts": [
        {
          "line": "return-fees",
          "amount": -200
        },
        {
          "line": "refunds",
          "amount": 0
        }
      ],
      "percent": 0
    },
    {
      "key": "ads",
      "amount": -32025,
      "parts": [
        {
          "line": "ad-spend",
          "amount": -32025
        }
      ],
      "percent": -22
    },
    {
      "key": "expenses",
      "amount": -85500,
      "parts": [
        {
          "line": "expenses",
          "amount": -85500
        }
      ],
      "percent": -59
    }
  ],
  "grossProfit": {
    "amount": 134140,
    "percent": 92
  },
  "netProfit": {
    "amount": 16615,
    "percent": 11
  },
  "sharedElsewhere": null,
  "missing": [
    {
      "key": "buy-prices",
      "count": 1
    },
    {
      "key": "missing-units",
      "count": 3
    }
  ],
  "missingCount": 2,
  "changedSince": null,
  "perDelivered": {
    "state": "incomplete"
  },
  "adCostPerDelivered": 6405,
  "deliveryRate": {
    "percent": 83,
    "of": 6,
    "count": 5
  },
  "confirmationRate": {
    "percent": 78,
    "of": 9,
    "count": 7
  },
  "series": [
    {
      "day": "2026-12-31",
      "collected": 36000,
      "costs": 2200,
      "net": 33800
    },
    {
      "day": "2027-01-01",
      "collected": 0,
      "costs": 18000,
      "net": -18000
    },
    {
      "day": "2027-01-02",
      "collected": 109500,
      "costs": 108685,
      "net": 815
    }
  ]
}
```

