# GET /orders?q=

Search over number, buyer name, phone and the products of the order (D4204, D4205). The text is normalised: Arabic letter variants (alef and hamza forms, the final heh and teh marbuta, diacritics) read alike, Latin text is case and accent insensitive, and a phone matches in any common format.

### An Arabic name typed without the hamza (ايمان finds إيمان خليفي)

```http
GET http://127.0.0.1:23100/orders?tab=all&q=%D8%A7%D9%8A%D9%85%D8%A7%D9%86&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3d1-lt4GjgJQAiLvWtwpTjT0LHAKf4Y"
date: Sat, 05 Dec 2026 13:54:44 GMT

{
  "items": [
    {
      "id": "254968603273596928",
      "orderId": "14",
      "orderNumber": "#00000014",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "31",
      "communeOns": 3101,
      "deliveryType": "home",
      "phoneE164": "+213666753579",
      "customerName": "إيمان خليفي",
      "itemCount": 1,
      "total": 3650,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-29T16:54:36.642Z",
      "statusSince": "2026-11-29T16:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:35.485Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTExLTI5VDE2OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2MDMyNzM1OTY5MjgiXQ",
    "endCursor": "WyIyMDI2LTExLTI5VDE2OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2MDMyNzM1OTY5MjgiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### The final heh for the teh marbuta (فاطمه finds فاطمة الزهراء)

```http
GET http://127.0.0.1:23100/orders?tab=all&q=%D9%81%D8%A7%D8%B7%D9%85%D9%87&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3d3-8hscQMoHK71D+2fMMnAi/Uq6U6w"
date: Sat, 05 Dec 2026 13:54:44 GMT

{
  "items": [
    {
      "id": "254968586219556864",
      "orderId": "10",
      "orderNumber": "#00000010",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "09",
      "communeOns": 901,
      "deliveryType": "home",
      "phoneE164": "+213555880455",
      "customerName": "فاطمة الزهراء",
      "itemCount": 1,
      "total": 3800,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-28T12:54:36.642Z",
      "statusSince": "2026-11-28T12:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:35.069Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTExLTI4VDEyOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg1ODYyMTk1NTY4NjQiXQ",
    "endCursor": "WyIyMDI2LTExLTI4VDEyOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg1ODYyMTk1NTY4NjQiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### A Latin name in lower case

```http
GET http://127.0.0.1:23100/orders?tab=all&q=amina&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"93a-1+5FGmr+F5YBvndneccFv2S2Y1o"
date: Sat, 05 Dec 2026 13:54:44 GMT

{
  "items": [
    {
      "id": "254968671993073664",
      "orderId": "30",
      "orderNumber": "#00000030",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-04T08:54:36.642Z",
      "statusSince": "2026-12-04T08:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 2,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968548521152512",
      "orderId": "2",
      "orderNumber": "#00000002",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-26T04:54:36.642Z",
      "statusSince": "2026-11-26T04:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.386Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 1,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968543894835200",
      "orderId": "1",
      "orderNumber": "#00000001",
      "storeId": "254968353691541504",
      "status": "Delivered",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-25T21:54:36.642Z",
      "statusSince": "2026-11-25T21:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.228Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA0VDA4OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NzE5OTMwNzM2NjQiXQ",
    "endCursor": "WyIyMDI2LTExLTI1VDIxOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg1NDM4OTQ4MzUyMDAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### Two words of a buyer's name (the trigram path)

```http
GET http://127.0.0.1:23100/orders?tab=all&q=Amina%20Benali&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"93a-1+5FGmr+F5YBvndneccFv2S2Y1o"
date: Sat, 05 Dec 2026 13:54:44 GMT

{
  "items": [
    {
      "id": "254968671993073664",
      "orderId": "30",
      "orderNumber": "#00000030",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-04T08:54:36.642Z",
      "statusSince": "2026-12-04T08:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 2,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968548521152512",
      "orderId": "2",
      "orderNumber": "#00000002",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-26T04:54:36.642Z",
      "statusSince": "2026-11-26T04:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.386Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 1,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968543894835200",
      "orderId": "1",
      "orderNumber": "#00000001",
      "storeId": "254968353691541504",
      "status": "Delivered",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-25T21:54:36.642Z",
      "statusSince": "2026-11-25T21:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.228Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA0VDA4OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NzE5OTMwNzM2NjQiXQ",
    "endCursor": "WyIyMDI2LTExLTI1VDIxOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg1NDM4OTQ4MzUyMDAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### A phone as typed at home

```http
GET http://127.0.0.1:23100/orders?tab=all&q=0661234567&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"93a-1+5FGmr+F5YBvndneccFv2S2Y1o"
date: Sat, 05 Dec 2026 13:54:44 GMT

{
  "items": [
    {
      "id": "254968671993073664",
      "orderId": "30",
      "orderNumber": "#00000030",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-04T08:54:36.642Z",
      "statusSince": "2026-12-04T08:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 2,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968548521152512",
      "orderId": "2",
      "orderNumber": "#00000002",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-26T04:54:36.642Z",
      "statusSince": "2026-11-26T04:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.386Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 1,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968543894835200",
      "orderId": "1",
      "orderNumber": "#00000001",
      "storeId": "254968353691541504",
      "status": "Delivered",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-25T21:54:36.642Z",
      "statusSince": "2026-11-25T21:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.228Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA0VDA4OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NzE5OTMwNzM2NjQiXQ",
    "endCursor": "WyIyMDI2LTExLTI1VDIxOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg1NDM4OTQ4MzUyMDAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### The same phone in the international form

```http
GET http://127.0.0.1:23100/orders?tab=all&q=%2B213661234567&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"93a-1+5FGmr+F5YBvndneccFv2S2Y1o"
date: Sat, 05 Dec 2026 13:54:44 GMT

{
  "items": [
    {
      "id": "254968671993073664",
      "orderId": "30",
      "orderNumber": "#00000030",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-04T08:54:36.642Z",
      "statusSince": "2026-12-04T08:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 2,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968548521152512",
      "orderId": "2",
      "orderNumber": "#00000002",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-26T04:54:36.642Z",
      "statusSince": "2026-11-26T04:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.386Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 1,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968543894835200",
      "orderId": "1",
      "orderNumber": "#00000001",
      "storeId": "254968353691541504",
      "status": "Delivered",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-25T21:54:36.642Z",
      "statusSince": "2026-11-25T21:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.228Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA0VDA4OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NzE5OTMwNzM2NjQiXQ",
    "endCursor": "WyIyMDI2LTExLTI1VDIxOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg1NDM4OTQ4MzUyMDAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### The same phone without the trunk zero

```http
GET http://127.0.0.1:23100/orders?tab=all&q=661234567&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"93a-1+5FGmr+F5YBvndneccFv2S2Y1o"
date: Sat, 05 Dec 2026 13:54:45 GMT

{
  "items": [
    {
      "id": "254968671993073664",
      "orderId": "30",
      "orderNumber": "#00000030",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-04T08:54:36.642Z",
      "statusSince": "2026-12-04T08:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 2,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968548521152512",
      "orderId": "2",
      "orderNumber": "#00000002",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-26T04:54:36.642Z",
      "statusSince": "2026-11-26T04:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.386Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 1,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968543894835200",
      "orderId": "1",
      "orderNumber": "#00000001",
      "storeId": "254968353691541504",
      "status": "Delivered",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-25T21:54:36.642Z",
      "statusSince": "2026-11-25T21:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.228Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA0VDA4OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NzE5OTMwNzM2NjQiXQ",
    "endCursor": "WyIyMDI2LTExLTI1VDIxOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg1NDM4OTQ4MzUyMDAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### An order number, typed with its # (digits alone are words, matched by similarity)

```http
GET http://127.0.0.1:23100/orders?tab=all&q=%2300000023&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3af-gm07A4GElhZPe6xIr+rA0RgC1/c"
date: Sat, 05 Dec 2026 13:54:45 GMT

{
  "items": [
    {
      "id": "254968640489656320",
      "orderId": "23",
      "orderNumber": "#00000023",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "06",
      "communeOns": 601,
      "deliveryType": "home",
      "phoneE164": "+213691218108",
      "customerName": "Farid Amrani",
      "itemCount": 1,
      "total": 3990,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-02T07:54:36.642Z",
      "statusSince": "2026-12-02T07:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTAyVDA3OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NDA0ODk2NTYzMjAiXQ",
    "endCursor": "WyIyMDI2LTEyLTAyVDA3OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NDA0ODk2NTYzMjAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### A word of the product's name

```http
GET http://127.0.0.1:23100/orders?tab=all&q=%D9%83%D8%AA%D8%A7%D9%86&limit=100&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"5dd8-ibGhNIm0wed4YYAyBgx5kbkEJIE"
date: Sat, 05 Dec 2026 13:54:45 GMT

{
  "items": [
    {
      "id": "254968688497659904",
      "orderId": "34",
      "orderNumber": "#00000034",
      "storeId": "254968353691541504",
      "status": "Delivered",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "09",
      "communeOns": 901,
      "deliveryType": "home",
      "phoneE164": "+213521119199",
      "customerName": "مريم بوزيد",
      "itemCount": 1,
      "total": 3800,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-05T12:54:36.642Z",
      "statusSince": "2026-12-05T12:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:35.621Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968684005560320",
      "orderId": "33",
      "orderNumber": "#00000033",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "25",
      "communeOns": 2501,
      "deliveryType": "home",
      "phoneE164": "+213718400918",
      "customerName": "Nabil Rezig",
      "itemCount": 1,
      "total": 4000,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-05T05:54:36.642Z",
      "statusSince": "2026-12-05T05:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968680289406976",
      "orderId": "32",
      "orderNumber": "#00000032",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "31",
      "communeOns": 3101,
      "deliveryType": "home",
      "phoneE164": "+213615682637",
      "customerName": "Chaima Yahiaoui",
      "itemCount": 1,
      "total": 3650,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-04T22:54:36.642Z",
      "statusSince": "2026-12-04T22:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968676074131456",
      "orderId": "31",
      "orderNumber": "#00000031",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213512964356",
      "customerName": "Zakaria Mokrani",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-04T15:54:36.642Z",
      "statusSince": "2026-12-04T15:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968671993073664",
      "orderId": "30",
      "orderNumber": "#00000030",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-04T08:54:36.642Z",
      "statusSince": "2026-12-04T08:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 2,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968667215761408",
      "orderId": "29",
      "orderNumber": "#00000029",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "06",
      "communeOns": 601,
      "deliveryType": "home",
      "phoneE164": "+213607527794",
      "customerName": "Imad Guerroudj",
      "itemCount": 1,
      "total": 3990,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-04T01:54:36.642Z",
      "statusSince": "2026-12-04T01:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968662417477632",
      "orderId": "28",
      "orderNumber": "#00000028",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "09",
      "communeOns": 901,
      "deliveryType": "home",
      "phoneE164": "+213504809513",
      "customerName": "Djamila Rahmani",
      "itemCount": 1,
      "total": 3800,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-03T18:54:36.642Z",
      "statusSince": "2026-12-03T18:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968658428694528",
      "orderId": "27",
      "orderNumber": "#00000027",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "25",
      "communeOns": 2501,
      "deliveryType": "home",
      "phoneE164": "+213702091232",
      "customerName": "Tarek Bensalah",
      "itemCount": 1,
      "total": 4000,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-03T11:54:36.642Z",
      "statusSince": "2026-12-03T11:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968653869486080",
      "orderId": "26",
      "orderNumber": "#00000026",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "31",
      "communeOns": 3101,
      "deliveryType": "home",
      "phoneE164": "+213699372951",
      "customerName": "ليلى بن عمار",
      "itemCount": 1,
      "total": 3650,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-03T04:54:36.642Z",
      "statusSince": "2026-12-03T04:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968649851342848",
      "orderId": "25",
      "orderNumber": "#00000025",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213596654670",
      "customerName": "Mounir Hadjadj",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-02T21:54:36.642Z",
      "statusSince": "2026-12-02T21:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968645044670464",
      "orderId": "24",
      "orderNumber": "#00000024",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "19",
      "communeOns": 1901,
      "deliveryType": "home",
      "phoneE164": "+213793936389",
      "customerName": "Sabrina Lakhdar",
      "itemCount": 1,
      "total": 3950,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-02T14:54:36.642Z",
      "statusSince": "2026-12-02T14:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968640489656320",
      "orderId": "23",
      "orderNumber": "#00000023",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "06",
      "communeOns": 601,
      "deliveryType": "home",
      "phoneE164": "+213691218108",
      "customerName": "Farid Amrani",
      "itemCount": 1,
      "total": 3990,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-02T07:54:36.642Z",
      "statusSince": "2026-12-02T07:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968636937080832",
      "orderId": "22",
      "orderNumber": "#00000022",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "09",
      "communeOns": 901,
      "deliveryType": "home",
      "phoneE164": "+213588499827",
      "customerName": "نور الهدى",
      "itemCount": 1,
      "total": 3800,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-02T00:54:36.642Z",
      "statusSince": "2026-12-02T00:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968632407232512",
      "orderId": "21",
      "orderNumber": "#00000021",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "25",
      "communeOns": 2501,
      "deliveryType": "home",
      "phoneE164": "+213785781546",
      "customerName": "Anis Zerrouki",
      "itemCount": 1,
      "total": 4000,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-01T17:54:36.642Z",
      "statusSince": "2026-12-01T17:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968628510724096",
      "orderId": "20",
      "orderNumber": "#00000020",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "31",
      "communeOns": 3101,
      "deliveryType": "home",
      "phoneE164": "+213683063265",
      "customerName": "Rania Ouali",
      "itemCount": 1,
      "total": 3650,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-01T10:54:36.642Z",
      "statusSince": "2026-12-01T10:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968623980875776",
      "orderId": "19",
      "orderNumber": "#00000019",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": true,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "31",
      "communeOns": 3101,
      "deliveryType": "home",
      "phoneE164": "+213771987654",
      "customerName": "Lina Cherif",
      "itemCount": 1,
      "total": 3650,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-12-01T03:54:36.642Z",
      "statusSince": "2026-12-01T03:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 1,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968619564273664",
      "orderId": "18",
      "orderNumber": "#00000018",
      "storeId": "254968353691541504",
      "status": "Pending",
      "isSpam": false,
      "isDuplicate": true,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "31",
      "communeOns": 3101,
      "deliveryType": "home",
      "phoneE164": "+213771987654",
      "customerName": "Lina Cherif",
      "itemCount": 1,
      "total": 3650,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-30T20:54:36.642Z",
      "statusSince": "2026-11-30T20:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968615713902592",
      "orderId": "17",
      "orderNumber": "#00000017",
      "storeId": "254968353691541504",
      "status": "Scheduled",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "06",
      "communeOns": 601,
      "deliveryType": "home",
      "phoneE164": "+213674908422",
      "customerName": "Bilal Ferhat",
      "itemCount": 1,
      "total": 3990,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-30T13:54:36.642Z",
      "statusSince": "2026-11-30T13:54:36.642Z",
      "scheduledAt": "2026-12-08T13:54:36.140Z",
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968611532181504",
      "orderId": "16",
      "orderNumber": "#00000016",
      "storeId": "254968353691541504",
      "status": "Scheduled",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "09",
      "communeOns": 901,
      "deliveryType": "home",
      "phoneE164": "+213572190141",
      "customerName": "Soraya Mansouri",
      "itemCount": 1,
      "total": 3800,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-30T06:54:36.642Z",
      "statusSince": "2026-11-30T06:54:36.642Z",
      "scheduledAt": "2026-12-07T13:54:35.999Z",
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968607748919296",
      "orderId": "15",
      "orderNumber": "#00000015",
      "storeId": "254968353691541504",
      "status": "Scheduled",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "25",
      "communeOns": 2501,
      "deliveryType": "home",
      "phoneE164": "+213769471860",
      "customerName": "Omar Tebboune",
      "itemCount": 1,
      "total": 4000,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-29T23:54:36.642Z",
      "statusSince": "2026-11-29T23:54:36.642Z",
      "scheduledAt": "2026-12-06T13:54:35.848Z",
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968603273596928",
      "orderId": "14",
      "orderNumber": "#00000014",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "31",
      "communeOns": 3101,
      "deliveryType": "home",
      "phoneE164": "+213666753579",
      "customerName": "إيمان خليفي",
      "itemCount": 1,
      "total": 3650,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-29T16:54:36.642Z",
      "statusSince": "2026-11-29T16:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:35.485Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968598269792256",
      "orderId": "13",
      "orderNumber": "#00000013",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213564035298",
      "customerName": "Redouane Belkacem",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-29T09:54:36.642Z",
      "statusSince": "2026-11-29T09:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:35.421Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968594645913600",
      "orderId": "12",
      "orderNumber": "#00000012",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "19",
      "communeOns": 1901,
      "deliveryType": "home",
      "phoneE164": "+213761317017",
      "customerName": "Meriem Saadi",
      "itemCount": 1,
      "total": 3950,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-29T02:54:36.642Z",
      "statusSince": "2026-11-29T02:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:35.277Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968590107676672",
      "orderId": "11",
      "orderNumber": "#00000011",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "06",
      "communeOns": 601,
      "deliveryType": "home",
      "phoneE164": "+213658598736",
      "customerName": "Walid Hamidi",
      "itemCount": 1,
      "total": 3990,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-28T19:54:36.642Z",
      "statusSince": "2026-11-28T19:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:35.175Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968586219556864",
      "orderId": "10",
      "orderNumber": "#00000010",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "09",
      "communeOns": 901,
      "deliveryType": "home",
      "phoneE164": "+213555880455",
      "customerName": "فاطمة الزهراء",
      "itemCount": 1,
      "total": 3800,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-28T12:54:36.642Z",
      "statusSince": "2026-11-28T12:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:35.069Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968581769400320",
      "orderId": "9",
      "orderNumber": "#00000009",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": "2",
      "wilayaCode": "25",
      "communeOns": 2501,
      "deliveryType": "home",
      "phoneE164": "+213753162174",
      "customerName": "Samir Kaci",
      "itemCount": 1,
      "total": 4000,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-28T05:54:36.642Z",
      "statusSince": "2026-11-28T05:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.971Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968576258084864",
      "orderId": "8",
      "orderNumber": "#00000008",
      "storeId": "254968353691541504",
      "status": "Shipped",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "31",
      "communeOns": 3101,
      "deliveryType": "home",
      "phoneE164": "+213650443893",
      "customerName": "Nadia Boudiaf",
      "itemCount": 1,
      "total": 3650,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-27T22:54:36.642Z",
      "statusSince": "2026-11-27T22:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.870Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968572357382144",
      "orderId": "7",
      "orderNumber": "#00000007",
      "storeId": "254968353691541504",
      "status": "Returned",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213547725612",
      "customerName": "محمد الأمين",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-27T15:54:36.642Z",
      "statusSince": "2026-11-27T15:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.729Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968567496183808",
      "orderId": "6",
      "orderNumber": "#00000006",
      "storeId": "254968353691541504",
      "status": "Delivered",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "19",
      "communeOns": 1901,
      "deliveryType": "home",
      "phoneE164": "+213745007331",
      "customerName": "Lina Cherif",
      "itemCount": 1,
      "total": 3950,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-27T08:54:36.642Z",
      "statusSince": "2026-11-27T08:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.608Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968562710482944",
      "orderId": "5",
      "orderNumber": "#00000005",
      "storeId": "254968353691541504",
      "status": "Delivered",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "06",
      "communeOns": 601,
      "deliveryType": "home",
      "phoneE164": "+213642289050",
      "customerName": "Yacine Meziane",
      "itemCount": 1,
      "total": 3990,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-27T01:54:36.642Z",
      "statusSince": "2026-11-27T01:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.495Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968557509545984",
      "orderId": "4",
      "orderNumber": "#00000004",
      "storeId": "254968353691541504",
      "status": "Cancelled",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "09",
      "communeOns": 901,
      "deliveryType": "home",
      "phoneE164": "+213539570769",
      "customerName": "سارة بوعلام",
      "itemCount": 1,
      "total": 3800,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-26T18:54:36.642Z",
      "statusSince": "2026-11-26T18:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968553017446400",
      "orderId": "3",
      "orderNumber": "#00000003",
      "storeId": "254968353691541504",
      "status": "Cancelled",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "25",
      "communeOns": 2501,
      "deliveryType": "home",
      "phoneE164": "+213736852488",
      "customerName": "Karim Haddad",
      "itemCount": 1,
      "total": 4000,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-26T11:54:36.642Z",
      "statusSince": "2026-11-26T11:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": null,
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968548521152512",
      "orderId": "2",
      "orderNumber": "#00000002",
      "storeId": "254968353691541504",
      "status": "Confirmed",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-26T04:54:36.642Z",
      "statusSince": "2026-11-26T04:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.386Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 1,
      "address": "Cite des Annassers bloc 4"
    },
    {
      "id": "254968543894835200",
      "orderId": "1",
      "orderNumber": "#00000001",
      "storeId": "254968353691541504",
      "status": "Delivered",
      "isSpam": false,
      "isDuplicate": false,
      "riskLevel": null,
      "riskReasons": [],
      "assigneeId": null,
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "phoneE164": "+213661234567",
      "customerName": "Amina Benali",
      "itemCount": 1,
      "total": 3700,
      "discountTotal": 0,
      "hasDiscount": false,
      "source": "storefront",
      "channel": "storefront",
      "signals": [
        "TURNSTILE_MISSING"
      ],
      "createdAt": "2026-11-25T21:54:36.642Z",
      "statusSince": "2026-11-25T21:54:36.642Z",
      "scheduledAt": null,
      "confirmedAt": "2026-12-05T13:54:34.228Z",
      "customStatusId": null,
      "cancelReasonId": null,
      "buyerOrdersBefore": 0,
      "address": "Cite des Annassers bloc 4"
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA1VDEyOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2ODg0OTc2NTk5MDQiXQ",
    "endCursor": "WyIyMDI2LTExLTI1VDIxOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg1NDM4OTQ4MzUyMDAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### Nothing matches: an empty page, not an error

```http
GET http://127.0.0.1:23100/orders?tab=all&q=zzzzzz&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"7b-qP17CLhSFlag2L0BdeHEm4jiLNM"
date: Sat, 05 Dec 2026 13:54:45 GMT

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

