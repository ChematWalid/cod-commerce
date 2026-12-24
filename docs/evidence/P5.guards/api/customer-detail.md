# GET /customers/:id

`block` carries the cancel reasons and whether one is required (issue 619).

### A buyer with one order not shipped

```http
GET http://127.0.0.1:23100/customers/261763462860902400
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
etag: W/"63c-RQiu5V2I8rdfgzUvtvJJC31rjxc"

{
  "id": "261763462860902400",
  "name": "Karim Messaoudi",
  "phone": "+213555010001",
  "phoneVisible": true,
  "wilayaCode": "16",
  "communeOns": 1601,
  "firstOrderAt": "2026-12-24T07:54:32.563Z",
  "lastOrderAt": "2026-12-24T07:54:32.563Z",
  "kpis": {
    "orders": {
      "count": 1,
      "inProgress": 1
    },
    "delivered": {
      "count": 0,
      "of": 0,
      "percent": null
    },
    "returned": {
      "count": 0,
      "lastAt": null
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
        "id": "261763462714097664",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000002",
        "status": "confirmed",
        "createdAt": "2026-12-24T07:54:32.563Z",
        "itemCount": 1,
        "total": 3700
      }
    ],
    "total": 1
  },
  "orders": {
    "items": [
      {
        "id": "261763462714097664",
        "storeId": "<STORE_DEMO>",
        "orderNumber": "#00000002",
        "status": "confirmed",
        "createdAt": "2026-12-24T07:54:32.563Z",
        "itemCount": 1,
        "total": 3700
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 50
  },
  "addresses": [
    {
      "wilayaCode": "16",
      "communeOns": 1601,
      "deliveryType": "home",
      "count": 1
    }
  ],
  "block": {
    "ordersPlaced": 1,
    "cancellable": 1,
    "reasonRequired": true,
    "cancelReasons": [
      {
        "id": "261763456644939776",
        "name": "لم يرد على الهاتف",
        "askForNote": false
      },
      {
        "id": "261763456678494208",
        "name": "غيّر رأيه",
        "askForNote": false
      },
      {
        "id": "261763456695271424",
        "name": "سعر التوصيل مرتفع",
        "askForNote": false
      },
      {
        "id": "261763456712048640",
        "name": "طلب وهمي / غير جاد",
        "askForNote": false
      },
      {
        "id": "261763456728825857",
        "name": "طلب مكرر",
        "askForNote": false
      },
      {
        "id": "261763456745603072",
        "name": "المنتج غير متوفر",
        "askForNote": false
      },
      {
        "id": "261763456758185985",
        "name": "أخرى",
        "askForNote": true
      }
    ]
  }
}
```

### Another business: 404

```http
GET http://127.0.0.1:23100/customers/261763462860902400
Authorization: Bearer [REDACTED]
vendure-token: [REDACTED]

HTTP/1.1 404 Not Found
content-type: application/json; charset=utf-8
etag: W/"1e-9wG1NbyZm2tko8E9eHt0zffo2Ik"

{
  "code": "customers.not-found"
}
```

