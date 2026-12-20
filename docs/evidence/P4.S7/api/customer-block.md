# POST /customers/:id/block and /customers/:id/unblock

Block refuses new orders from the phone in every store of the business (spam's ban, D4704): it needs `orders.customers.manage` and spam's own authority (`orders.spam.manage` and `orders.spam.view-phone` on every store). `alsoCancelUnshipped` also cancels the orders not shipped yet that the caller may cancel; the ban stands whatever the cancels do, and the answer counts them: `created` (this call made the ban), `cancelled`, `skipped` (a store where the caller may not cancel), `failed`, `remaining` (left past the inline cap). Writes need a JSON content type.

### Block Karim without cancelling anything (two returned orders, nothing unshipped)

```http
POST http://127.0.0.1:23100/customers/<CUSTOMER_KARIM>/block
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "reason": "fake_orders",
  "alsoCancelUnshipped": false
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"43-ZjPp/mrY0PdbdW9VCOmmmTUk8xY"

{
  "created": true,
  "cancelled": 0,
  "skipped": 0,
  "failed": 0,
  "remaining": 0
}
```

### Block Lila and cancel what has not shipped: 2 cancelled; her shipped order stays

```http
POST http://127.0.0.1:23100/customers/<CUSTOMER_LILA>/block
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "reason": "fake_orders",
  "alsoCancelUnshipped": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"43-W/sovC2G+CEp1yWUJTDhH9UvU54"

{
  "created": true,
  "cancelled": 2,
  "skipped": 0,
  "failed": 0,
  "remaining": 0
}
```

### Blocking again: created false, nothing left to cancel

```http
POST http://127.0.0.1:23100/customers/<CUSTOMER_LILA>/block
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "reason": "fake_orders",
  "alsoCancelUnshipped": true
}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"44-d2OYRBIunRsxL/1XIq5dWtDyZrQ"

{
  "created": false,
  "cancelled": 0,
  "skipped": 0,
  "failed": 0,
  "remaining": 0
}
```

### A body that is not a boolean is refused: 400

```http
POST http://127.0.0.1:23100/customers/<CUSTOMER_LILA>/block
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "reason": "fake_orders",
  "alsoCancelUnshipped": "yes"
}

HTTP/1.1 400 Bad Request
content-type: application/json; charset=utf-8
etag: W/"43-nrJiRLrMmKrYySCpTHifK+0vMHE"

{
  "code": "customers.invalid-input",
  "fields": [
    "alsoCancelUnshipped"
  ]
}
```

### A storefront order from Lila's number: 403 order.refused

```http
POST http://127.0.0.1:23001/api/store/orders
Host: demo.localhost
Origin: http://demo.localhost
Content-Type: application/json
CF-Connecting-IP: 192.0.2.29
User-Agent: Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36

{
  "quoteToken": "[REDACTED]",
  "stopdesk": false,
  "codes": [],
  "deviceId": "00000000-0000-4000-8000-000000000190",
  "pageMs": 42000,
  "formMs": 31000,
  "overweightFeeShown": 0,
  "turnstileToken": "[REDACTED]",
  "orderClient": {
    "name": "Lila Cherif",
    "phone": "0555010005",
    "provinceCode": "16",
    "townOns": "1601",
    "address": "Rue de test 1"
  },
  "orderItems": [
    {
      "variantId": "69",
      "quantity": 1
    }
  ]
}

HTTP/1.1 403 Forbidden
cache-control: private, no-store
content-type: application/json; charset=utf-8
date: Sun, 20 Dec 2026 06:16:06 GMT

{
  "code": "order.refused"
}
```

### Lila's orders in the database before and after the refused submit: unchanged (no order created)

```console
$ select count(*) from cod_order where phone = Lila's number
before: 4, after: 4
```

### The Blocked view lists both

```http
GET http://127.0.0.1:23100/customers?view=blocked
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"20e-LSM93GB/+OFTcQxkH3c6aVl6qdM"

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
      "isBanned": true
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
      "isBanned": true
    }
  ],
  "total": 2,
  "page": 1,
  "limit": 50,
  "standingVisible": true
}
```

### Lila's page after the block: blocked with its reason, two orders now cancelled, the shipped one untouched

```http
GET http://127.0.0.1:23100/customers/<CUSTOMER_LILA>
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"613-B7y7dZziGOdaL/K0toCIfoV+6k4"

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
      "inProgress": 1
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
  "isBanned": true,
  "banReason": "fake_orders",
  "bannedAt": "2026-12-20T06:16:04.169Z",
  "mayBlock": true,
  "inProgress": {
    "items": [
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
    "total": 1
  },
  "orders": {
    "items": [
      {
        "id": "260288837270376448",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000012",
        "status": "canceled",
        "createdAt": "2026-12-20T06:14:54.230Z",
        "itemCount": 1,
        "total": 3700
      },
      {
        "id": "260288830148448256",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000011",
        "status": "canceled",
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
    "ordersPlaced": 0,
    "cancellable": 0
  }
}
```

### Unblock Lila

```http
POST http://127.0.0.1:23100/customers/<CUSTOMER_LILA>/unblock
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"11-zBHEKW+AFIOFp9GjisvGIdt79Bg"

{
  "unbanned": true
}
```

### Unblocking again: unbanned false

```http
POST http://127.0.0.1:23100/customers/<CUSTOMER_LILA>/unblock
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{}

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"12-98qSz9lO6qIUsDF8PFmHecszgJU"

{
  "unbanned": false
}
```

### The other business's owner blocks Lila's id: 404, nothing banned

```http
POST http://127.0.0.1:23100/customers/<CUSTOMER_LILA>/block
Content-Type: application/json
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

{
  "reason": "fake_orders",
  "alsoCancelUnshipped": true
}

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"1e-9wG1NbyZm2tko8E9eHt0zffo2Ik"

{
  "code": "customers.not-found"
}
```

