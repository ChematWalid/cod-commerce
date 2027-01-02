# GET /finance/ads-spend

The ad spend, in DZD at the rate of its day. Needs `finance.ad-spend.view`.

### Everything spent, what was corrected with it

```http
GET http://127.0.0.1:23100/finance/ads-spend
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"541-oBcOMEavz0CjM74/wqRXfhKXPAE"
date: Sat, 02 Jan 2027 09:39:27 GMT

{
  "rows": [
    {
      "id": "<AD_SPEND>",
      "platform": "tiktok",
      "currency": "DZD",
      "spentOn": "2027-01-02",
      "storeId": "<STORE_DEMO>",
      "productId": "52",
      "productName": "Synthetic scarf",
      "adId": "120210000000000002",
      "walletId": null,
      "note": null,
      "actorId": "2",
      "bookedAmount": 900,
      "amount": 800,
      "dzd": 800,
      "corrections": [
        {
          "id": "265051353322094592",
          "amount": -100,
          "note": "The bill says so",
          "actorId": "2",
          "createdAt": "2027-01-02T09:39:27.048Z"
        }
      ]
    },
    {
      "id": "265049919012732928",
      "platform": "meta",
      "currency": "DZD",
      "spentOn": "2027-01-02",
      "storeId": "<STORE_DEMO>",
      "productId": "52",
      "productName": "Synthetic scarf",
      "adId": "120210000000000001",
      "walletId": null,
      "note": null,
      "actorId": "2",
      "bookedAmount": 1200,
      "amount": 1200,
      "dzd": 1200,
      "corrections": []
    },
    {
      "id": "265049868957908992",
      "platform": "tiktok",
      "currency": "DZD",
      "spentOn": "2027-01-02",
      "storeId": null,
      "productId": null,
      "productName": null,
      "adId": null,
      "walletId": "<WALLET_CASH>",
      "note": null,
      "actorId": "2",
      "bookedAmount": 5000,
      "amount": 5000,
      "dzd": 5000,
      "corrections": []
    },
    {
      "id": "265049868760776704",
      "platform": "meta",
      "currency": "USD",
      "spentOn": "2027-01-02",
      "storeId": "<STORE_DEMO>",
      "productId": "45",
      "productName": "Synthetic sandals",
      "adId": null,
      "walletId": null,
      "note": "Shoes, first week",
      "actorId": "2",
      "bookedAmount": 10050,
      "amount": 10050,
      "dzd": 24924,
      "corrections": []
    }
  ],
  "nextCursor": null,
  "members": {
    "2": "Demo Owner"
  }
}
```

### A last day before the first: 422

```http
GET http://127.0.0.1:23100/finance/ads-spend?from=2026-12-31&to=2026-12-01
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
GET http://127.0.0.1:23100/finance/ads-spend
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7c-Hw4TgK014RyvKSgkbTqYkOqwPcU"
date: Sat, 02 Jan 2027 09:39:29 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2027-01-02T09:39:29.171Z",
  "path": "/finance/ads-spend"
}
```

