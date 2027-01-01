# GET /inventory/missing

The units a return recorded missing, longest missing first, with the units of every delivery company. Needs `inventory.missing.view`; values also `inventory.buy-prices`; the order is named only to a member who may see it.

### What is missing

```http
GET http://127.0.0.1:23100/inventory/missing
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"654-dMsMbQZd6hFFsmRQOfJhxiyDMSQ"
date: Tue, 29 Dec 2026 12:36:22 GMT

{
  "totals": [
    {
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "units": 8,
      "value": "7200",
      "unitsWithoutPrice": 0
    },
    {
      "carrierAccount": null,
      "units": 1,
      "value": "900",
      "unitsWithoutPrice": 0
    }
  ],
  "items": [
    {
      "id": "<MISSING_SCREENS>",
      "storeId": "<STORE_DEMO>",
      "productId": "87",
      "variantId": "123",
      "title": "Synthetic robe",
      "name": "Synthetic robe",
      "sku": "",
      "units": 5,
      "since": "2026-12-17T12:36:22.388Z",
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "order": {
        "id": "<ORDER_SCREENS>",
        "orderNumber": "#00000022",
        "returnId": "263646317945815040",
        "parcelId": "263646306105298945",
        "trackingNumber": "#00000022"
      },
      "value": "4500"
    },
    {
      "id": "<MISSING_SETTLED>",
      "storeId": "<STORE_DEMO>",
      "productId": "88",
      "variantId": "124",
      "title": "Synthetic belt",
      "name": "Synthetic belt",
      "sku": "",
      "units": 3,
      "since": "2026-12-29T12:36:21.199Z",
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000023",
        "returnId": "263646320181379072",
        "parcelId": "263646306105298946",
        "trackingNumber": "#00000023"
      },
      "value": "2700"
    },
    {
      "id": "<MISSING_KEPT>",
      "storeId": "<STORE_DEMO>",
      "productId": "89",
      "variantId": "125",
      "title": "Synthetic gloves",
      "name": "Synthetic gloves",
      "sku": "",
      "units": 1,
      "since": "2026-12-29T12:36:21.922Z",
      "carrierAccount": null,
      "order": {
        "id": "<ORDER_KEPT>",
        "orderNumber": "#00000024",
        "returnId": "263646323092230144",
        "parcelId": null,
        "trackingNumber": null
      },
      "value": "900"
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-17T12:36:22.388Z_<MISSING_SCREENS>",
    "endCursor": "2026-12-29T12:36:21.922Z_<MISSING_KEPT>",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Of one delivery company: the totals stay whole

```http
GET http://127.0.0.1:23100/inventory/missing?carrierAccountId=<ACCOUNT_ENDS_COURIER>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4e3-PfJ815/3W0XMEYjmTUrJAbhc1UA"
date: Tue, 29 Dec 2026 12:36:22 GMT

{
  "totals": [
    {
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "units": 8,
      "value": "7200",
      "unitsWithoutPrice": 0
    },
    {
      "carrierAccount": null,
      "units": 1,
      "value": "900",
      "unitsWithoutPrice": 0
    }
  ],
  "items": [
    {
      "id": "<MISSING_SCREENS>",
      "storeId": "<STORE_DEMO>",
      "productId": "87",
      "variantId": "123",
      "title": "Synthetic robe",
      "name": "Synthetic robe",
      "sku": "",
      "units": 5,
      "since": "2026-12-17T12:36:22.388Z",
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "order": {
        "id": "<ORDER_SCREENS>",
        "orderNumber": "#00000022",
        "returnId": "263646317945815040",
        "parcelId": "263646306105298945",
        "trackingNumber": "#00000022"
      },
      "value": "4500"
    },
    {
      "id": "<MISSING_SETTLED>",
      "storeId": "<STORE_DEMO>",
      "productId": "88",
      "variantId": "124",
      "title": "Synthetic belt",
      "name": "Synthetic belt",
      "sku": "",
      "units": 3,
      "since": "2026-12-29T12:36:21.199Z",
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000023",
        "returnId": "263646320181379072",
        "parcelId": "263646306105298946",
        "trackingNumber": "#00000023"
      },
      "value": "2700"
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-17T12:36:22.388Z_<MISSING_SCREENS>",
    "endCursor": "2026-12-29T12:36:21.199Z_<MISSING_SETTLED>",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### Units no parcel brought: the buyer returned them, and one was not there

```http
GET http://127.0.0.1:23100/inventory/missing?carrierAccountId=none
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"2f0-GMBD4XsxdRihQokTwYWw5zknALk"
date: Tue, 29 Dec 2026 12:36:22 GMT

{
  "totals": [
    {
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "units": 8,
      "value": "7200",
      "unitsWithoutPrice": 0
    },
    {
      "carrierAccount": null,
      "units": 1,
      "value": "900",
      "unitsWithoutPrice": 0
    }
  ],
  "items": [
    {
      "id": "<MISSING_KEPT>",
      "storeId": "<STORE_DEMO>",
      "productId": "89",
      "variantId": "125",
      "title": "Synthetic gloves",
      "name": "Synthetic gloves",
      "sku": "",
      "units": 1,
      "since": "2026-12-29T12:36:21.922Z",
      "carrierAccount": null,
      "order": {
        "id": "<ORDER_KEPT>",
        "orderNumber": "#00000024",
        "returnId": "263646323092230144",
        "parcelId": null,
        "trackingNumber": null
      },
      "value": "900"
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T12:36:21.922Z_<MISSING_KEPT>",
    "endCursor": "2026-12-29T12:36:21.922Z_<MISSING_KEPT>",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### After the first row

```http
GET http://127.0.0.1:23100/inventory/missing?after=2026-12-17T12:36:22.388Z_<MISSING_SCREENS>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4a1-JzkGgBnrTyey9yFWWK7pnTAaeNY"
date: Tue, 29 Dec 2026 12:36:22 GMT

{
  "totals": [
    {
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "units": 8,
      "value": "7200",
      "unitsWithoutPrice": 0
    },
    {
      "carrierAccount": null,
      "units": 1,
      "value": "900",
      "unitsWithoutPrice": 0
    }
  ],
  "items": [
    {
      "id": "<MISSING_SETTLED>",
      "storeId": "<STORE_DEMO>",
      "productId": "88",
      "variantId": "124",
      "title": "Synthetic belt",
      "name": "Synthetic belt",
      "sku": "",
      "units": 3,
      "since": "2026-12-29T12:36:21.199Z",
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000023",
        "returnId": "263646320181379072",
        "parcelId": "263646306105298946",
        "trackingNumber": "#00000023"
      },
      "value": "2700"
    },
    {
      "id": "<MISSING_KEPT>",
      "storeId": "<STORE_DEMO>",
      "productId": "89",
      "variantId": "125",
      "title": "Synthetic gloves",
      "name": "Synthetic gloves",
      "sku": "",
      "units": 1,
      "since": "2026-12-29T12:36:21.922Z",
      "carrierAccount": null,
      "order": {
        "id": "<ORDER_KEPT>",
        "orderNumber": "#00000024",
        "returnId": "263646323092230144",
        "parcelId": null,
        "trackingNumber": null
      },
      "value": "900"
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-29T12:36:21.199Z_<MISSING_SETTLED>",
    "endCursor": "2026-12-29T12:36:21.922Z_<MISSING_KEPT>",
    "hasNextPage": false,
    "hasPreviousPage": true
  }
}
```

### Before the last row

```http
GET http://127.0.0.1:23100/inventory/missing?before=2026-12-29T12:36:21.922Z_<MISSING_KEPT>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4e2-K+DMvL2qLIKMZ/CgNm+/dkitGiE"
date: Tue, 29 Dec 2026 12:36:22 GMT

{
  "totals": [
    {
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "units": 8,
      "value": "7200",
      "unitsWithoutPrice": 0
    },
    {
      "carrierAccount": null,
      "units": 1,
      "value": "900",
      "unitsWithoutPrice": 0
    }
  ],
  "items": [
    {
      "id": "<MISSING_SCREENS>",
      "storeId": "<STORE_DEMO>",
      "productId": "87",
      "variantId": "123",
      "title": "Synthetic robe",
      "name": "Synthetic robe",
      "sku": "",
      "units": 5,
      "since": "2026-12-17T12:36:22.388Z",
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "order": {
        "id": "<ORDER_SCREENS>",
        "orderNumber": "#00000022",
        "returnId": "263646317945815040",
        "parcelId": "263646306105298945",
        "trackingNumber": "#00000022"
      },
      "value": "4500"
    },
    {
      "id": "<MISSING_SETTLED>",
      "storeId": "<STORE_DEMO>",
      "productId": "88",
      "variantId": "124",
      "title": "Synthetic belt",
      "name": "Synthetic belt",
      "sku": "",
      "units": 3,
      "since": "2026-12-29T12:36:21.199Z",
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "order": {
        "id": "<ORDER_SETTLED>",
        "orderNumber": "#00000023",
        "returnId": "263646320181379072",
        "parcelId": "263646306105298946",
        "trackingNumber": "#00000023"
      },
      "value": "2700"
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-17T12:36:22.388Z_<MISSING_SCREENS>",
    "endCursor": "2026-12-29T12:36:21.199Z_<MISSING_SETTLED>",
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

### Both at once: 422

```http
GET http://127.0.0.1:23100/inventory/missing?after=2026-12-17T12:36:22.388Z_<MISSING_SCREENS>&before=2026-12-29T12:36:21.922Z_<MISSING_KEPT>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 422 Unprocessable Entity
content-type: application/json; charset=utf-8
etag: W/"62-by0Kk8igS+iK5+O6c3C6Zp3A2H4"
date: Tue, 29 Dec 2026 12:36:23 GMT

{
  "statusCode": 422,
  "code": "inventory.invalid-input",
  "message": "Some of the details are not valid."
}
```

### A store of another business: 403

```http
GET http://127.0.0.1:23100/inventory/missing?storeIds=<STORE_SECOND>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"b5-SwlOPTTAjKb3ywti5VYCByVKsGU"
date: Tue, 29 Dec 2026 12:36:23 GMT

{
  "statusCode": 403,
  "code": "inventory.store-stock-forbidden",
  "message": "You can’t see the stock of one of these stores. Choose other stores, or ask your team’s admin for access."
}
```

### Another business sees its own only

```http
GET http://127.0.0.1:23100/inventory/missing
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"75-vz6WHMiBZnKl0vQWrIrqiKgcsIE"
date: Tue, 29 Dec 2026 12:36:23 GMT

{
  "totals": [],
  "items": [],
  "pageInfo": {
    "startCursor": null,
    "endCursor": null,
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### A member without inventory.buy-prices: no value

```http
GET http://127.0.0.1:23100/inventory/missing
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"43c-GQ5Sfk/UkjKohAkqFNa0zppft5Y"
date: Tue, 29 Dec 2026 12:36:25 GMT

{
  "totals": [
    {
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "units": 5
    },
    {
      "carrierAccount": null,
      "units": 1
    }
  ],
  "items": [
    {
      "id": "<MISSING_SCREENS>",
      "storeId": "<STORE_DEMO>",
      "productId": "87",
      "variantId": "123",
      "title": "Synthetic robe",
      "name": "Synthetic robe",
      "sku": "",
      "units": 5,
      "since": "2026-12-17T12:36:22.388Z",
      "carrierAccount": {
        "id": "<ACCOUNT_ENDS_COURIER>",
        "name": "Ends courier"
      },
      "order": {
        "id": "<ORDER_SCREENS>",
        "orderNumber": "#00000022",
        "returnId": "263646317945815040",
        "parcelId": "263646306105298945",
        "trackingNumber": "#00000022"
      }
    },
    {
      "id": "<MISSING_KEPT>",
      "storeId": "<STORE_DEMO>",
      "productId": "89",
      "variantId": "125",
      "title": "Synthetic gloves",
      "name": "Synthetic gloves",
      "sku": "",
      "units": 1,
      "since": "2026-12-29T12:36:21.922Z",
      "carrierAccount": null,
      "order": {
        "id": "<ORDER_KEPT>",
        "orderNumber": "#00000024",
        "returnId": "263646323092230144",
        "parcelId": null,
        "trackingNumber": null
      }
    }
  ],
  "pageInfo": {
    "startCursor": "2026-12-17T12:36:22.388Z_<MISSING_SCREENS>",
    "endCursor": "2026-12-29T12:36:21.922Z_<MISSING_KEPT>",
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

### A member who may see stock, without inventory.missing.view: 403

```http
GET http://127.0.0.1:23100/inventory/missing
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"7c-foI467LirItwIWW4B2fhptQ5+9g"
date: Tue, 29 Dec 2026 12:36:26 GMT

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-29T12:36:26.029Z",
  "path": "/inventory/missing"
}
```

