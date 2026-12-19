# GET /orders

The merchant orders list (D4200, D4214): one query string, the dashboard's URL state, newest first. A keyset page answers `items`, `pageInfo` (cursors both ways) and, for an unfiltered tab, its `totalCount`. `storeIds` narrows to stores the caller may list; every other filter narrows and combines. Reads need `orders.view`. `status` is the read model's state name; the API vocabulary is used in the filters.

### The default view: the To confirm tab, five rows, with the tab's total

```http
GET http://127.0.0.1:23100/orders?tab=to-confirm&limit=5&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"e97-YMCoysrxfFi90Hh8Bg3C71wx6lw"
date: Sat, 05 Dec 2026 13:54:41 GMT

{
  "items": [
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
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA1VDA1OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2ODQwMDU1NjAzMjAiXQ",
    "endCursor": "WyIyMDI2LTEyLTA0VDAxOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NjcyMTU3NjE0MDgiXQ",
    "hasNextPage": true,
    "hasPreviousPage": false
  },
  "totalCount": {
    "tab": "to-confirm",
    "count": 16,
    "capped": false
  }
}
```

### The next page: after the last row's cursor

```http
GET http://127.0.0.1:23100/orders?tab=to-confirm&limit=5&storeIds=254968353691541504&after=WyIyMDI2LTEyLTA0VDAxOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NjcyMTU3NjE0MDgiXQ
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"ea3-9kkc4n4XXHwMQzo3pVxziXaP1l8"
date: Sat, 05 Dec 2026 13:54:41 GMT

{
  "items": [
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
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTAzVDE4OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NjI0MTc0Nzc2MzIiXQ",
    "endCursor": "WyIyMDI2LTEyLTAyVDE0OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NDUwNDQ2NzA0NjQiXQ",
    "hasNextPage": true,
    "hasPreviousPage": true
  },
  "totalCount": {
    "tab": "to-confirm",
    "count": 16,
    "capped": false
  }
}
```

### The previous page: before the second page's first row, the first page again

```http
GET http://127.0.0.1:23100/orders?tab=to-confirm&limit=5&storeIds=254968353691541504&before=WyIyMDI2LTEyLTAzVDE4OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NjI0MTc0Nzc2MzIiXQ
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"e97-YMCoysrxfFi90Hh8Bg3C71wx6lw"
date: Sat, 05 Dec 2026 13:54:41 GMT

{
  "items": [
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
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA1VDA1OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2ODQwMDU1NjAzMjAiXQ",
    "endCursor": "WyIyMDI2LTEyLTA0VDAxOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NjcyMTU3NjE0MDgiXQ",
    "hasNextPage": true,
    "hasPreviousPage": false
  },
  "totalCount": {
    "tab": "to-confirm",
    "count": 16,
    "capped": false
  }
}
```

### Delivered and returned orders on the All tab (two statuses of one filter)

```http
GET http://127.0.0.1:23100/orders?tab=all&statuses=delivered,returned&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"eea-oKXMKs8s1xWaNYi12FNIqHTTmPU"
date: Sat, 05 Dec 2026 13:54:41 GMT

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

### One wilaya (31)

```http
GET http://127.0.0.1:23100/orders?tab=all&wilayaCodes=31&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"1402-cGLHX2+sE4f6pGu5sOYkkoicqvY"
date: Sat, 05 Dec 2026 13:54:42 GMT

{
  "items": [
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
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA0VDIyOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2ODAyODk0MDY5NzYiXQ",
    "endCursor": "WyIyMDI2LTExLTI3VDIyOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg1NzYyNTgwODQ4NjQiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### Duplicates only: the pending pair of one phone and product

```http
GET http://127.0.0.1:23100/orders?tab=all&duplicates=only&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"65a-J374cxc1OeGpWavBOZ78r75m9ak"
date: Sat, 05 Dec 2026 13:54:43 GMT

{
  "items": [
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
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTAxVDAzOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2MjM5ODA4NzU3NzYiXQ",
    "endCursor": "WyIyMDI2LTExLTMwVDIwOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2MTk1NjQyNzM2NjQiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### Assigned to me and confirmed (two filters combine)

```http
GET http://127.0.0.1:23100/orders?tab=all&assignee=me&statuses=confirmed&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"959-ApqefYSFZPMNC19PixmPYIgvCmU"
date: Sat, 05 Dec 2026 13:54:43 GMT

{
  "items": [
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
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTExLTI4VDE5OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg1OTAxMDc2NzY2NzIiXQ",
    "endCursor": "WyIyMDI2LTExLTI4VDA1OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg1ODE3Njk0MDAzMjAiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### The last 24 hours, cancelled orders left out

```http
GET http://127.0.0.1:23100/orders?tab=all&datePreset=24h&excludedStatuses=canceled&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"bdd-ajVyxH3pFsJZ+1lojMcGExOdiZI"
date: Sat, 05 Dec 2026 13:54:43 GMT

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
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA1VDEyOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2ODg0OTc2NTk5MDQiXQ",
    "endCursor": "WyIyMDI2LTEyLTA0VDE1OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NzYwNzQxMzE0NTYiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### Home delivery without a discount, at least one item

```http
GET http://127.0.0.1:23100/orders?tab=all&deliveryType=home&hasDiscount=false&itemCountMin=1&limit=3&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"92b-+tzKh5uq8SZ4nqJrzw/jS7QdcyQ"
date: Sat, 05 Dec 2026 13:54:43 GMT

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
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA1VDEyOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2ODg0OTc2NTk5MDQiXQ",
    "endCursor": "WyIyMDI2LTEyLTA0VDIyOjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2ODAyODk0MDY5NzYiXQ",
    "hasNextPage": true,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### A returning buyer: the third order of one phone lists two earlier ones

```http
GET http://127.0.0.1:23100/orders?tab=to-confirm&q=0661234567&storeIds=254968353691541504
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3b0-k7dTt+QQ0XpJ/fF0f3kLpJLpMMw"
date: Sat, 05 Dec 2026 13:54:43 GMT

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
    }
  ],
  "pageInfo": {
    "startCursor": "WyIyMDI2LTEyLTA0VDA4OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NzE5OTMwNzM2NjQiXQ",
    "endCursor": "WyIyMDI2LTEyLTA0VDA4OjU0OjM2LjY0MjgzOFoiLCIyNTQ5Njg2NzE5OTMwNzM2NjQiXQ",
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "totalCount": null
}
```

### An unknown filter value: 400

```http
GET http://127.0.0.1:23100/orders?tab=all&statuses=nonsense
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"73-JJA5PYyexGVeIxpjaf7pY/cv3f0"
date: Sat, 05 Dec 2026 13:54:43 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders"
}
```

### A page of 500 rows: 400, the most is 100

```http
GET http://127.0.0.1:23100/orders?limit=500
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"73-JJA5PYyexGVeIxpjaf7pY/cv3f0"
date: Sat, 05 Dec 2026 13:54:44 GMT

{
  "statusCode": 400,
  "code": "order-ops.invalid-input",
  "message": "Some of the details are not valid.",
  "path": "/orders"
}
```

