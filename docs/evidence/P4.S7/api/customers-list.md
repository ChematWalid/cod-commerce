# GET /customers

The business-wide customers (D4700, D4703): one row per phone with counters recounted from the orders, the delivery record and `spent` (delivered orders only, whole DZD). Views are data: `repeat` is two orders or more, `new` one, `returned` at least one returned, `blocked` the banned phones. Reads need `orders.customers.view`; `isBanned` and the Blocked view are shown to a caller who may learn standings (D4718). Offset paging with the total.

### The default list: 11 customers, newest order first, with counters and the viewer's standing

```http
GET http://127.0.0.1:23100/customers?limit=100
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"a49-w8stlcZ94sbS7xuOEXAMIUn1Fs0"

{
  "items": [
    {
      "id": "260288925665329152",
      "name": "Soraya Mebarki",
      "phone": "+213666020003",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 1,
      "deliveredCount": 0,
      "returnedCount": 0,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:15:15.292Z",
      "isBanned": false
    },
    {
      "id": "260288903913668608",
      "name": "Rachid Amrani",
      "phone": "+213555020001",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 2,
      "deliveredCount": 2,
      "returnedCount": 0,
      "spent": 17000,
      "lastOrderAt": "2026-12-20T06:15:14.630Z",
      "isBanned": false
    },
    {
      "id": "260288886163374080",
      "name": "Hakim Larbi",
      "phone": "+213777020002",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 0,
      "returnedCount": 1,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:15:07.820Z",
      "isBanned": false
    },
    {
      "id": "260288861391814656",
      "name": "Fares Bouzid",
      "phone": "+213777010008",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 6900,
      "lastOrderAt": "2026-12-20T06:15:03.118Z",
      "isBanned": false
    },
    {
      "id": "260288849123475456",
      "name": "Nadia Saidi",
      "phone": "+213555010007",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 6900,
      "lastOrderAt": "2026-12-20T06:14:58.198Z",
      "isBanned": false
    },
    {
      "id": "260288841716334592",
      "name": "Omar Brahimi",
      "phone": "+213666010006",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 6900,
      "lastOrderAt": "2026-12-20T06:14:56.478Z",
      "isBanned": false
    },
    {
      "id": "<CUSTOMER_LILA>",
      "name": "Lila Cherif",
      "phone": "+213555010005",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 4,
      "deliveredCount": 0,
      "returnedCount": 1,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:14:54.230Z",
      "isBanned": false
    },
    {
      "id": "<CUSTOMER_KARIM>",
      "name": "Karim Messaoudi",
      "phone": "+213777010004",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 2,
      "deliveredCount": 0,
      "returnedCount": 2,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:14:50.041Z",
      "isBanned": false
    },
    {
      "id": "260288813228621824",
      "name": "Samia Kaci",
      "phone": "+213666010003",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 2,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 10100,
      "lastOrderAt": "2026-12-20T06:14:48.074Z",
      "isBanned": false
    },
    {
      "id": "260288802050801664",
      "name": "Yacine Haddad",
      "phone": "+213555010002",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 1,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 6900,
      "lastOrderAt": "2026-12-20T06:14:44.993Z",
      "isBanned": false
    },
    {
      "id": "<CUSTOMER_AMINA>",
      "name": "Amina Benali",
      "phone": "+213555010001",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 2,
      "returnedCount": 1,
      "spent": 17000,
      "lastOrderAt": "2026-12-20T06:14:44.137Z",
      "isBanned": false
    }
  ],
  "total": 11,
  "page": 1,
  "limit": 100,
  "standingVisible": true
}
```

### The Repeat view (two orders or more), most orders first: 9 customers

```http
GET http://127.0.0.1:23100/customers?view=repeat&sort=orders&order=desc
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"873-tNta7xMZ61tBhTEAIP66fUQZ9Ks"

{
  "items": [
    {
      "id": "<CUSTOMER_LILA>",
      "name": "Lila Cherif",
      "phone": "+213555010005",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 4,
      "deliveredCount": 0,
      "returnedCount": 1,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:14:54.230Z",
      "isBanned": false
    },
    {
      "id": "260288886163374080",
      "name": "Hakim Larbi",
      "phone": "+213777020002",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 0,
      "returnedCount": 1,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:15:07.820Z",
      "isBanned": false
    },
    {
      "id": "260288861391814656",
      "name": "Fares Bouzid",
      "phone": "+213777010008",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 6900,
      "lastOrderAt": "2026-12-20T06:15:03.118Z",
      "isBanned": false
    },
    {
      "id": "260288849123475456",
      "name": "Nadia Saidi",
      "phone": "+213555010007",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 6900,
      "lastOrderAt": "2026-12-20T06:14:58.198Z",
      "isBanned": false
    },
    {
      "id": "260288841716334592",
      "name": "Omar Brahimi",
      "phone": "+213666010006",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 6900,
      "lastOrderAt": "2026-12-20T06:14:56.478Z",
      "isBanned": false
    },
    {
      "id": "<CUSTOMER_AMINA>",
      "name": "Amina Benali",
      "phone": "+213555010001",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 2,
      "returnedCount": 1,
      "spent": 17000,
      "lastOrderAt": "2026-12-20T06:14:44.137Z",
      "isBanned": false
    },
    {
      "id": "260288903913668608",
      "name": "Rachid Amrani",
      "phone": "+213555020001",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 2,
      "deliveredCount": 2,
      "returnedCount": 0,
      "spent": 17000,
      "lastOrderAt": "2026-12-20T06:15:14.630Z",
      "isBanned": false
    },
    {
      "id": "<CUSTOMER_KARIM>",
      "name": "Karim Messaoudi",
      "phone": "+213777010004",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 2,
      "deliveredCount": 0,
      "returnedCount": 2,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:14:50.041Z",
      "isBanned": false
    },
    {
      "id": "260288813228621824",
      "name": "Samia Kaci",
      "phone": "+213666010003",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 2,
      "deliveredCount": 1,
      "returnedCount": 0,
      "spent": 10100,
      "lastOrderAt": "2026-12-20T06:14:48.074Z",
      "isBanned": false
    }
  ],
  "total": 9,
  "page": 1,
  "limit": 50,
  "standingVisible": true
}
```

### The Returned view, narrowed by returnsMin=1 and sorted by spent: 4 customers

```http
GET http://127.0.0.1:23100/customers?view=returned&returnsMin=1&sort=spent
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"3e1-AYHl47y9i1pf7Ch02BX4fWSfNZ0"

{
  "items": [
    {
      "id": "<CUSTOMER_AMINA>",
      "name": "Amina Benali",
      "phone": "+213555010001",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 2,
      "returnedCount": 1,
      "spent": 17000,
      "lastOrderAt": "2026-12-20T06:14:44.137Z",
      "isBanned": false
    },
    {
      "id": "260288886163374080",
      "name": "Hakim Larbi",
      "phone": "+213777020002",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 0,
      "returnedCount": 1,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:15:07.820Z",
      "isBanned": false
    },
    {
      "id": "<CUSTOMER_LILA>",
      "name": "Lila Cherif",
      "phone": "+213555010005",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 4,
      "deliveredCount": 0,
      "returnedCount": 1,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:14:54.230Z",
      "isBanned": false
    },
    {
      "id": "<CUSTOMER_KARIM>",
      "name": "Karim Messaoudi",
      "phone": "+213777010004",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 2,
      "deliveredCount": 0,
      "returnedCount": 2,
      "spent": 0,
      "lastOrderAt": "2026-12-20T06:14:50.041Z",
      "isBanned": false
    }
  ],
  "total": 4,
  "page": 1,
  "limit": 50,
  "standingVisible": true
}
```

### A name search

```http
GET http://127.0.0.1:23100/customers?search=Benali
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"12b-O7HjNiXnwVD2xjFnm/9ypghJpR8"

{
  "items": [
    {
      "id": "<CUSTOMER_AMINA>",
      "name": "Amina Benali",
      "phone": "+213555010001",
      "wilayaCode": "16",
      "communeOns": 1601,
      "ordersCount": 3,
      "deliveredCount": 2,
      "returnedCount": 1,
      "spent": 17000,
      "lastOrderAt": "2026-12-20T06:14:44.137Z",
      "isBanned": false
    }
  ],
  "total": 1,
  "page": 1,
  "limit": 50,
  "standingVisible": true
}
```

### A lower bound above its upper bound is refused: 400, customers.invalid-input

```http
GET http://127.0.0.1:23100/customers?ordersMin=5&ordersMax=2
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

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

