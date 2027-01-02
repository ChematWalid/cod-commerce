# GET /finance/products

What each product earned. Needs `finance.profit.view`; profit needs `inventory.buy-prices`.

### By what was collected

```http
GET http://127.0.0.1:23100/finance/products?from=2026-12-31&to=2027-01-02&limit=2
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"228-n00qhK+U9YCpwFmYEuerfSeAWM4"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "rows": [
    {
      "productId": "46",
      "name": "Synthetic linen shirt",
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 36000,
      "profit": 33775,
      "perDelivered": {
        "state": "known",
        "amount": 33775
      },
      "incomplete": false
    },
    {
      "productId": "47",
      "name": "Synthetic silk shirt",
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 36000,
      "profit": 33775,
      "perDelivered": {
        "state": "known",
        "amount": 33775
      },
      "incomplete": false
    }
  ],
  "tiedToNoProduct": {
    "collected": 0,
    "profit": -77660,
    "incomplete": false
  },
  "nextCursor": "WyJjb2xsZWN0ZWQiLC0zNjAwMCwiNDciXQ"
}
```

### Those that lose money, shared costs spread over them

```http
GET http://127.0.0.1:23100/finance/products?from=2026-12-31&to=2027-01-02&view=losing&spread=true&sort=profit
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"31a-iuOA5OZgg6TdsFB1KS0Aah3dgNI"
date: Sat, 02 Jan 2027 09:39:28 GMT

{
  "rows": [
    {
      "productId": "50",
      "name": "Synthetic velvet shirt",
      "delivered": 0,
      "deliveryRate": {
        "percent": 0,
        "of": 1,
        "count": 0
      },
      "collected": 0,
      "profit": -200,
      "perDelivered": {
        "state": "none"
      },
      "incomplete": false
    },
    {
      "productId": "52",
      "name": "Synthetic scarf",
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 1500,
      "profit": -1126,
      "perDelivered": {
        "state": "incomplete"
      },
      "incomplete": true
    },
    {
      "productId": "53",
      "name": "Synthetic belt",
      "delivered": 0,
      "deliveryRate": null,
      "collected": 0,
      "profit": -2700,
      "perDelivered": {
        "state": "none"
      },
      "incomplete": false
    },
    {
      "productId": "45",
      "name": "Synthetic sandals",
      "delivered": 0,
      "deliveryRate": null,
      "collected": 0,
      "profit": -37025,
      "perDelivered": {
        "state": "none"
      },
      "incomplete": false
    }
  ],
  "tiedToNoProduct": {
    "collected": 0,
    "profit": 0,
    "incomplete": false
  },
  "nextCursor": null
}
```

### A member without a finance permission: 403

```http
GET http://127.0.0.1:23100/finance/products?from=2026-12-31&to=2027-01-02&storeId=<STORE_DEMO>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"b4-N4/E/4NV0fVJn4IuU/68nNQsYes"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.411Z",
  "path": "/finance/products?from=2026-12-31&to=2027-01-02&storeId=<STORE_DEMO>"
}
```

### Another business names it: 404

```http
GET http://127.0.0.1:23100/finance/products?from=2026-12-31&to=2027-01-02&storeId=<STORE_DEMO>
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

### With `finance.profit.view` only: no profit

```http
GET http://127.0.0.1:23100/finance/products?from=2026-12-31&to=2027-01-02
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"457-yGhblViTx6h22WG9BTp04EKnL0E"
date: Sat, 02 Jan 2027 09:39:32 GMT

{
  "rows": [
    {
      "productId": "46",
      "name": "Synthetic linen shirt",
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 36000
    },
    {
      "productId": "47",
      "name": "Synthetic silk shirt",
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 36000
    },
    {
      "productId": "48",
      "name": "Synthetic wool shirt",
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 36000
    },
    {
      "productId": "49",
      "name": "Synthetic denim shirt",
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 36000
    },
    {
      "productId": "52",
      "name": "Synthetic scarf",
      "delivered": 1,
      "deliveryRate": {
        "percent": 100,
        "of": 1,
        "count": 1
      },
      "collected": 1500
    },
    {
      "productId": "45",
      "name": "Synthetic sandals",
      "delivered": 0,
      "deliveryRate": null,
      "collected": 0
    },
    {
      "productId": "50",
      "name": "Synthetic velvet shirt",
      "delivered": 0,
      "deliveryRate": {
        "percent": 0,
        "of": 1,
        "count": 0
      },
      "collected": 0
    },
    {
      "productId": "51",
      "name": "Synthetic satin shirt",
      "delivered": 0,
      "deliveryRate": null,
      "collected": 0
    },
    {
      "productId": "53",
      "name": "Synthetic belt",
      "delivered": 0,
      "deliveryRate": null,
      "collected": 0
    }
  ],
  "tiedToNoProduct": {
    "collected": 0
  },
  "nextCursor": null
}
```

### Sorted by a profit one may not see: 403

```http
GET http://127.0.0.1:23100/finance/products?from=2026-12-31&to=2027-01-02&sort=profit
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"a5-IMRIYhulLBfJSDj8xKwiXOhjUWo"
date: Sat, 02 Jan 2027 09:39:32 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:32.520Z",
  "path": "/finance/products?from=2026-12-31&to=2027-01-02&sort=profit"
}
```

