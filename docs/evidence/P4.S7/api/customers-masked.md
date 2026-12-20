# A viewer without orders.spam.view-phone

A member with `orders.customers.view` and no phone permission (the seeded orders clerk with that one key added) reads the same customers with masked phones (spam's rule, D4510). A phone search is refused, the standing is not shown (`standingVisible` false, no `isBanned`), the detail carries no number to call or message (`phoneVisible` false) and `mayBlock` is false. Writes are refused.

### The list: phones masked, no standing

```http
GET http://127.0.0.1:23100/customers?limit=100
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"9e7-zcBDJqQOEXDLFuCwPpwlPrWHGLM"

{
  "items": [
    {
      "id": "260288925665329152",
      "name": "Soraya Mebarki",
      "phone": "0666 •• •• 03",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 1,
      "deliveredCount": 0,
      "returnedCount": 0,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:15:15.292Z"
    },
    {
      "id": "260288903913668608",
      "name": "Rachid Amrani",
      "phone": "0555 •• •• 01",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 2,
      "deliveredCount": 2,
      "returnedCount": 0,
      "spent": 17000,
      "lastOrderAt": "2026-12-20T06:15:14.630Z"
    },
    {
      "id": "260288886163374080",
      "name": "Hakim Larbi",
      "phone": "0777 •• •• 02",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 0,
      "returnedCount": 1,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:15:07.820Z"
    },
    {
      "id": "260288861391814656",
      "name": "Fares Bouzid",
      "phone": "0777 •• •• 08",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 6900,
      "lastOrderAt": "2026-12-20T06:15:03.118Z"
    },
    {
      "id": "260288849123475456",
      "name": "Nadia Saidi",
      "phone": "0555 •• •• 07",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 6900,
      "lastOrderAt": "2026-12-20T06:14:58.198Z"
    },
    {
      "id": "260288841716334592",
      "name": "Omar Brahimi",
      "phone": "0666 •• •• 06",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 6900,
      "lastOrderAt": "2026-12-20T06:14:56.478Z"
    },
    {
      "id": "<CUSTOMER_LILA>",
      "name": "Lila Cherif",
      "phone": "0555 •• •• 05",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 4,
      "deliveredCount": 0,
      "returnedCount": 1,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:14:54.230Z"
    },
    {
      "id": "<CUSTOMER_KARIM>",
      "name": "Karim Messaoudi",
      "phone": "0777 •• •• 04",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 2,
      "deliveredCount": 0,
      "returnedCount": 2,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:14:50.041Z"
    },
    {
      "id": "260288813228621824",
      "name": "Samia Kaci",
      "phone": "0666 •• •• 03",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 2,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 10100,
      "lastOrderAt": "2026-12-20T06:14:48.074Z"
    },
    {
      "id": "260288802050801664",
      "name": "Yacine Haddad",
      "phone": "0555 •• •• 02",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 1,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 6900,
      "lastOrderAt": "2026-12-20T06:14:44.993Z"
    },
    {
      "id": "<CUSTOMER_AMINA>",
      "name": "Amina Benali",
      "phone": "0555 •• •• 01",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 2,
      "returnedCount": 1,
      "spent": 17000,
      "lastOrderAt": "2026-12-20T06:14:44.137Z"
    }
  ],
  "total": 11,
  "page": 1,
  "limit": 100,
  "standingVisible": false
}
```

### Searching by phone is refused: 403 customers.phone-search-forbidden

```http
GET http://127.0.0.1:23100/customers?search=0555010001
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"2b-BfeiWHAqq3S13Fl99qSMvdYfOiI"

{
  "code": "customers.phone-search-forbidden"
}
```

### The detail: masked phone, phoneVisible false, mayBlock false, no block counts

```http
GET http://127.0.0.1:23100/customers/<CUSTOMER_AMINA>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"23e-Yd8Ki0uRZ2TsFjyOtRnYn6PxpdU"

{
  "id": "<CUSTOMER_AMINA>",
  "name": "Amina Benali",
  "phone": "0555 •• •• 01",
  "phoneVisible": false,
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
  "internalNote": "Calls back after 6 pm. Prefers the desk.",
  "mayBlock": false,
  "inProgress": {
    "items": [],
    "total": 0
  },
  "orders": {
    "items": [],
    "total": 0,
    "page": 1,
    "limit": 50
  },
  "addresses": [],
  "block": null
}
```

### Blocking without the manage permission: 403

```http
POST http://127.0.0.1:23100/customers/<CUSTOMER_AMINA>/block
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "reason": "fake_orders",
  "alsoCancelUnshipped": false
}

HTTP/1.1 403 Forbidden
content-type: application/json; charset=utf-8
etag: W/"8d-c9U0Ub6unqPLh8PLG0DY5PFB4G4"

{
  "statusCode": 403,
  "message": "FORBIDDEN: error.forbidden",
  "timestamp": "2026-12-20T06:16:11.378Z",
  "path": "/customers/<CUSTOMER_AMINA>/block"
}
```

### The export masks the same way

```http
GET http://127.0.0.1:23100/customers/export?view=repeat
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: text/csv
content-disposition: attachment; filename="customers.csv"

name,phone,wilaya,commune,orders,in_progress,delivered,returned,cancelled,spent,first_order_at,last_order_at,blocked
Rachid Amrani,0555 •• •• 01,16,1601,2,0,2,0,0,17000,2026-12-20T06:15:09.346Z,2026-12-20T06:15:14.630Z,
Hakim Larbi,0777 •• •• 02,16,1601,3,2,0,1,0,0,2026-12-20T06:15:05.268Z,2026-12-20T06:15:07.820Z,
Fares Bouzid,0777 •• •• 08,16,1601,3,2,1,0,0,6900,2026-12-20T06:14:59.546Z,2026-12-20T06:15:03.118Z,
Nadia Saidi,0555 •• •• 07,16,1601,3,2,1,0,0,6900,2026-12-20T06:14:57.165Z,2026-12-20T06:14:58.198Z,
Omar Brahimi,0666 •• •• 06,16,1601,3,2,1,0,0,6900,2026-12-20T06:14:55.122Z,2026-12-20T06:14:56.478Z,
Lila Cherif,0555 •• •• 05,16,1601,4,1,0,1,2,0,2026-12-20T06:14:50.902Z,2026-12-20T06:14:54.230Z,
Karim Messaoudi,0777 •• •• 04,16,1601,2,0,0,2,0,0,2026-12-20T06:14:49.158Z,2026-12-20T06:14:50.041Z,
Samia Kaci,0666 •• •• 03,16,1601,2,1,1,0,0,10100,2026-12-20T06:14:45.859Z,2026-12-20T06:14:48.074Z,
Amina Benali,0555 •• •• 01,16,1601,3,0,2,1,0,17000,2026-12-20T06:14:42.517Z,2026-12-20T06:14:44.137Z,
```

