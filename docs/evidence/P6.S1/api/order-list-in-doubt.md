# GET /orders?parcel=in-doubt

The orders whose parcel the carrier never confirmed, or has although the order does not follow it. Needs `orders.view`, like the list.

### Every such order of the business

```http
GET http://127.0.0.1:23100/orders?tab=all&parcel=in-doubt&limit=100
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"104c-1e3F94aFKx1ikfXMsaMtaQhCus0"
date: Fri, 01 Jan 2027 13:03:03 GMT

{
  "items": [
    {
      "id": "<ORDER_UNCOUNTED>",
      "orderId": "22",
      "orderNumber": "#00000022",
      "storeId": "<STORE_DEMO>",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "isLost": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555010016",
      "customerName": "Mounir Kaci",
      "itemCount": 1,
      "total": 3000,
      "collect": 3000,
      "exchangeState": null,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "dashboard",
      "channel": "dashboard",
      "signals": [],
      "createdAt": "2027-01-01T13:01:59.618Z",
      "statusSince": "2027-01-01T13:01:59.852Z",
      "scheduledAt": null,
      "confirmedAt": "2027-01-01T13:01:59.852Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "1 Rue Didouche Mourad",
      "standing": {
        "isBanned": false,
        "banReason": null
      }
    },
    {
      "id": "<ORDER_CALLEDOFF>",
      "orderId": "21",
      "orderNumber": "#00000021",
      "storeId": "<STORE_DEMO>",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "isLost": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555010015",
      "customerName": "Mounir Slimani",
      "itemCount": 1,
      "total": 3000,
      "collect": 3000,
      "exchangeState": null,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "dashboard",
      "channel": "dashboard",
      "signals": [],
      "createdAt": "2027-01-01T13:01:59.103Z",
      "statusSince": "2027-01-01T13:01:59.333Z",
      "scheduledAt": null,
      "confirmedAt": "2027-01-01T13:01:59.333Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "1 Rue Didouche Mourad",
      "standing": {
        "isBanned": false,
        "banReason": null
      }
    },
    {
      "id": "<ORDER_FOUNDLATE>",
      "orderId": "20",
      "orderNumber": "#00000020",
      "storeId": "<STORE_DEMO>",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "isLost": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555010014",
      "customerName": "Mounir Haddad",
      "itemCount": 1,
      "total": 3000,
      "collect": 3000,
      "exchangeState": null,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "dashboard",
      "channel": "dashboard",
      "signals": [],
      "createdAt": "2027-01-01T13:01:58.375Z",
      "statusSince": "2027-01-01T13:01:58.691Z",
      "scheduledAt": null,
      "confirmedAt": "2027-01-01T13:01:58.691Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "1 Rue Didouche Mourad",
      "standing": {
        "isBanned": false,
        "banReason": null
      }
    },
    {
      "id": "<ORDER_TAKEN>",
      "orderId": "19",
      "orderNumber": "#00000019",
      "storeId": "<STORE_DEMO>",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "isLost": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555010013",
      "customerName": "Mounir Cherif",
      "itemCount": 1,
      "total": 3000,
      "collect": 3000,
      "exchangeState": null,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "dashboard",
      "channel": "dashboard",
      "signals": [],
      "createdAt": "2027-01-01T13:01:57.713Z",
      "statusSince": "2027-01-01T13:01:57.992Z",
      "scheduledAt": null,
      "confirmedAt": "2027-01-01T13:01:57.992Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "1 Rue Didouche Mourad",
      "standing": {
        "isBanned": false,
        "banReason": null
      }
    },
    {
      "id": "<ORDER_UNSURE>",
      "orderId": "18",
      "orderNumber": "#00000018",
      "storeId": "<STORE_DEMO>",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "isLost": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213555010012",
      "customerName": "Mounir Amrani",
      "itemCount": 1,
      "total": 3000,
      "collect": 3000,
      "exchangeState": null,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "dashboard",
      "channel": "dashboard",
      "signals": [],
      "createdAt": "2027-01-01T13:01:57.043Z",
      "statusSince": "2027-01-01T13:01:57.308Z",
      "scheduledAt": null,
      "confirmedAt": "2027-01-01T13:01:57.308Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "1 Rue Didouche Mourad",
      "standing": {
        "isBanned": false,
        "banReason": null
      }
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI3LTAxLTAxVDEzOjAxOjU5LjYxODAwMFoiLCIyNjQ3Mzk5Mzc3MDQ3NDI5MTIiXQ",
    "endCursor": "WyIyMDI3LTAxLTAxVDEzOjAxOjU3LjA0MzAwMFoiLCIyNjQ3Mzk5MjcwMjYwNDQ5MjgiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### Another business: none

```http
GET http://127.0.0.1:23100/orders?tab=all&parcel=in-doubt&limit=100
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7b-qP17CLhSFlag2L0BdeHEm4jiLNM"
date: Fri, 01 Jan 2027 13:03:03 GMT

{
  "items": [],
  "pageInfo": {
    "startCursor": null,
    "endCursor": null,
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

