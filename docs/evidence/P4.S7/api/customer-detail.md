# GET /customers/:id and PATCH /customers/:id

A customer's page (D4703): the header, the four KPI tiles from the business-wide counters (`delivered.percent` is of the finished orders), the internal note, the standing, the orders in the caller's reach (the in-progress ones and a paged table of all), the addresses used with counts, `mayBlock` (whether the caller may block, as the block endpoint decides) and `block`, the counts the block dialog words itself with. The note is edited with `PATCH` (`orders.customers.manage`), clean text up to 2000 characters, and needs a JSON content type.

### Amina's page: 3 orders, 2 delivered of 3 finished, 1 returned, spent on the delivered ones, one address, nothing unshipped

```http
GET http://127.0.0.1:23100/customers/<CUSTOMER_AMINA>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"4a4-yw/u9SMEpOlDMNkWUGH8NwHU4bU"

{
  "id": "<CUSTOMER_AMINA>",
  "name": "Amina Benali",
  "phone": "+213555010001",
  "phoneVisible": true,
  "wilayaCode": "16",
  "communeOns": 1601,
  "firstOrderAt": "2026-12-20T06:14:42.517Z",
  "lastOrderAt": "2026-12-20T06:14:44.137Z",
  "kpis": {
    "orders": {
      "count": 3,
      "inProgress": 0
    },
    "delivered": {
      "count": 2,
      "of": 3,
      "percent": 67
    },
    "returned": {
      "count": 1,
      "lastAt": "2026-12-20T06:14:44.137Z"
    },
    "spent": 17000
  },
  "internalNote": "",
  "isBanned": false,
  "banReason": null,
  "bannedAt": null,
  "mayBlock": true,
  "inProgress": {
    "items": [],
    "total": 0
  },
  "orders": {
    "items": [
      {
        "id": "260288794618499072",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000003",
        "status": "returned",
        "createdAt": "2026-12-20T06:14:44.137Z",
        "itemCount": 1,
        "total": 3700
      },
      {
        "id": "260288791518908416",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000002",
        "status": "delivered",
        "createdAt": "2026-12-20T06:14:43.397Z",
        "itemCount": 3,
        "total": 10100
      },
      {
        "id": "260288788398346240",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000001",
        "status": "delivered",
        "createdAt": "2026-12-20T06:14:42.517Z",
        "itemCount": 2,
        "total": 6900
      }
    ],
    "total": 3,
    "page": 1,
    "limit": 50
  },
  "addresses": [
    {
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "count": 3
    }
  ],
  "block": {
    "ordersPlaced": 0,
    "cancellable": 0
  }
}
```

### Lila's page: four orders, one shipped and two pending: the block dialog counts the 2 it could cancel

```http
GET http://127.0.0.1:23100/customers/<CUSTOMER_LILA>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"748-3Lwd+91mLvLiKNeMdBKbRCeuGq0"

{
  "id": "<CUSTOMER_LILA>",
  "name": "Lila Cherif",
  "phone": "+213555010005",
  "phoneVisible": true,
  "wilayaCode": "16",
  "communeOns": 1601,
  "firstOrderAt": "2026-12-20T06:14:50.902Z",
  "lastOrderAt": "2026-12-20T06:14:54.230Z",
  "kpis": {
    "orders": {
      "count": 4,
      "inProgress": 3
    },
    "delivered": {
      "count": 0,
      "of": 1,
      "percent": 0
    },
    "returned": {
      "count": 1,
      "lastAt": "2026-12-20T06:14:50.902Z"
    },
    "spent": 0
  },
  "internalNote": "",
  "isBanned": false,
  "banReason": null,
  "bannedAt": null,
  "mayBlock": true,
  "inProgress": {
    "items": [
      {
        "id": "260288837270376448",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000012",
        "status": "pending",
        "createdAt": "2026-12-20T06:14:54.230Z",
        "itemCount": 1,
        "total": 3700
      },
      {
        "id": "260288830148448256",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000011",
        "status": "pending",
        "createdAt": "2026-12-20T06:14:52.514Z",
        "itemCount": 3,
        "total": 10100
      },
      {
        "id": "260288825723457536",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000010",
        "status": "dispatched",
        "createdAt": "2026-12-20T06:14:51.656Z",
        "itemCount": 2,
        "total": 6900
      }
    ],
    "total": 3
  },
  "orders": {
    "items": [
      {
        "id": "260288837270376448",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000012",
        "status": "pending",
        "createdAt": "2026-12-20T06:14:54.230Z",
        "itemCount": 1,
        "total": 3700
      },
      {
        "id": "260288830148448256",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000011",
        "status": "pending",
        "createdAt": "2026-12-20T06:14:52.514Z",
        "itemCount": 3,
        "total": 10100
      },
      {
        "id": "260288825723457536",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000010",
        "status": "dispatched",
        "createdAt": "2026-12-20T06:14:51.656Z",
        "itemCount": 2,
        "total": 6900
      },
      {
        "id": "260288822749696000",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000009",
        "status": "returned",
        "createdAt": "2026-12-20T06:14:50.902Z",
        "itemCount": 1,
        "total": 3700
      }
    ],
    "total": 4,
    "page": 1,
    "limit": 50
  },
  "addresses": [
    {
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "count": 4
    }
  ],
  "block": {
    "ordersPlaced": 2,
    "cancellable": 2
  }
}
```

### The second page of two orders each

```http
GET http://127.0.0.1:23100/customers/<CUSTOMER_AMINA>?ordersLimit=2&ordersPage=2
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"34b-9P7jBZvDPrd1WV+oTpDJ/8zob7M"

{
  "id": "<CUSTOMER_AMINA>",
  "name": "Amina Benali",
  "phone": "+213555010001",
  "phoneVisible": true,
  "wilayaCode": "16",
  "communeOns": 1601,
  "firstOrderAt": "2026-12-20T06:14:42.517Z",
  "lastOrderAt": "2026-12-20T06:14:44.137Z",
  "kpis": {
    "orders": {
      "count": 3,
      "inProgress": 0
    },
    "delivered": {
      "count": 2,
      "of": 3,
      "percent": 67
    },
    "returned": {
      "count": 1,
      "lastAt": "2026-12-20T06:14:44.137Z"
    },
    "spent": 17000
  },
  "internalNote": "",
  "isBanned": false,
  "banReason": null,
  "bannedAt": null,
  "mayBlock": true,
  "inProgress": {
    "items": [],
    "total": 0
  },
  "orders": {
    "items": [
      {
        "id": "260288788398346240",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000001",
        "status": "delivered",
        "createdAt": "2026-12-20T06:14:42.517Z",
        "itemCount": 2,
        "total": 6900
      }
    ],
    "total": 3,
    "page": 2,
    "limit": 2
  },
  "addresses": [
    {
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "count": 3
    }
  ],
  "block": {
    "ordersPlaced": 0,
    "cancellable": 0
  }
}
```

### Set the internal note

```http
PATCH http://127.0.0.1:23100/customers/<CUSTOMER_AMINA>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "internalNote": "Calls back after 6 pm. Prefers the desk."
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"55-bVgGtKLQiLTfEVB4G8luZ5QBhBQ"

{
  "id": "<CUSTOMER_AMINA>",
  "internalNote": "Calls back after 6 pm. Prefers the desk."
}
```

### An unknown key in the body is refused: 400

```http
PATCH http://127.0.0.1:23100/customers/<CUSTOMER_AMINA>
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "internalNote": "x",
  "extra": 1
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"30-lUAJpc1VeXj2U06DL/j9dHY2gOw"

{
  "code": "customers.invalid-input",
  "fields": [
    ""
  ]
}
```

### The other business's owner opens Amina's id: 404 customers.not-found, as for an id that does not exist

```http
GET http://127.0.0.1:23100/customers/<CUSTOMER_AMINA>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"1e-9wG1NbyZm2tko8E9eHt0zffo2Ik"

{
  "code": "customers.not-found"
}
```

### The other business's list: none of the first business's customers

```http
GET http://127.0.0.1:23100/customers
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"41-NByuvV6MAdHzKjaDxGmJkS+8C6Q"

{
  "items": [],
  "total": 0,
  "page": 1,
  "limit": 50,
  "standingVisible": true
}
```

